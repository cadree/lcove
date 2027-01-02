import { useEffect, useMemo, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { Haptics, ImpactStyle } from "@capacitor/haptics";
import {
  Check,
  Loader2,
  MapPin,
  MessageSquare,
  Search,
  ShieldCheck,
  UserPlus,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { VoiceMicButton } from "@/components/ui/VoiceMicButton";
import { PersonalInviteCard } from "@/components/people/PersonalInviteCard";
import { useFavorites } from "@/hooks/useFavorites";
import { useProfile } from "@/hooks/useProfile";
import { callRpc } from "@/lib/rpc";
import { memberInviteUrl } from "@/lib/memberReferrals";
import { getContactsSource, pickDeviceContacts } from "@/lib/contactsPicker";
import {
  buildPersonalInviteMessage,
  buildSmsHref,
  hashContactIdentifier,
  normalizeContactEmail,
  normalizeContactPhone,
  partitionMatchedContacts,
  prepareContactLookup,
  type ContactMatchRow,
  type LocalContact,
  type MatchedContactMember,
} from "@/lib/contactMatch";

interface ContactsCircleSheetProps {
  children?: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function ContactsCircleSheet({ children, open, onOpenChange }: ContactsCircleSheetProps) {
  const { profile } = useProfile();
  const { isFavorite, addFavorite, removeFavorite } = useFavorites();
  const [internalOpen, setInternalOpen] = useState(false);
  const isOpen = open !== undefined ? open : internalOpen;
  const setIsOpen = onOpenChange || setInternalOpen;

  const [syncing, setSyncing] = useState(false);
  const [hasSynced, setHasSynced] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [onEther, setOnEther] = useState<MatchedContactMember[]>([]);
  const [toInvite, setToInvite] = useState<LocalContact[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [manualInput, setManualInput] = useState("");
  const [manualChecking, setManualChecking] = useState(false);
  const [referralCode, setReferralCode] = useState("");

  const contactsSource = useMemo(() => getContactsSource(), []);

  useEffect(() => {
    if (!isOpen) return;
    callRpc<string>("get_my_member_referral_code")
      .then((code) => setReferralCode(code))
      .catch(() => setReferralCode(""));
  }, [isOpen]);

  const inviteLink = memberInviteUrl(referralCode);

  const handleSyncContacts = async () => {
    setSyncing(true);
    setStatusMessage(null);
    try {
      const picked = await pickDeviceContacts();
      if (picked.status === "denied") {
        setStatusMessage("Contacts permission was declined. You can enable it in Settings or invite friends with your link below.");
        return;
      }
      if (picked.status === "cancelled") {
        return;
      }
      if (picked.status === "unsupported") {
        setStatusMessage("Direct contact sync is available in the iOS app and supported mobile browsers. Check a friend below or share your personal invite pass.");
        return;
      }
      if (picked.status === "error") {
        setStatusMessage(picked.message);
        return;
      }

      const lookup = await prepareContactLookup(picked.contacts);
      let matches: ContactMatchRow[] = [];
      if (lookup.hashes.length > 0) {
        matches = (await callRpc<ContactMatchRow[]>("match_contact_hashes", {
          p_hashes: lookup.hashes,
        })) || [];
      }

      const partitioned = partitionMatchedContacts(picked.contacts, matches, lookup);
      setOnEther(partitioned.onEther);
      setToInvite(partitioned.toInvite);
      setHasSynced(true);
      if (partitioned.onEther.length > 0) {
        toast.success(
          "Found " +
            partitioned.onEther.length +
            (partitioned.onEther.length === 1 ? " creative" : " creatives") +
            " from your contacts",
        );
      } else {
        setStatusMessage("None of those contacts are on Ether yet — send them your personal pass below.");
      }
    } catch (err) {
      setStatusMessage(
        err instanceof Error ? err.message : "Could not check contacts right now.",
      );
    } finally {
      setSyncing(false);
    }
  };

  const handleManualCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = manualInput.trim();
    if (!raw) return;
    setManualChecking(true);
    setStatusMessage(null);
    try {
      const normEmail = normalizeContactEmail(raw);
      const normPhone = normEmail ? null : normalizeContactPhone(raw);
      const hash = normEmail
        ? await hashContactIdentifier("email", normEmail)
        : await hashContactIdentifier("phone", normPhone);

      if (!hash) {
        setStatusMessage("Enter a valid email address or phone number to check.");
        return;
      }

      const matches = (await callRpc<ContactMatchRow[]>("match_contact_hashes", {
        p_hashes: [hash],
      })) || [];

      if (matches.length > 0) {
        const merged = [...onEther];
        for (const m of matches) {
          if (!merged.some((existing) => existing.user_id === m.user_id)) {
            merged.unshift({ ...m, contactName: null });
          }
        }
        setOnEther(merged);
        setManualInput("");
        toast.success("Found on ETHER");
      } else {
        setStatusMessage("Not on ETHER yet — send them your personal invite pass below.");
      }
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : "Could not check that contact.");
    } finally {
      setManualChecking(false);
    }
  };

  const handleToggleFollow = (userId: string) => {
    if (Capacitor.isNativePlatform()) {
      void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
    }
    if (isFavorite(userId)) {
      removeFavorite.mutate(userId);
    } else {
      addFavorite.mutate(userId);
    }
  };

  const handleInviteContact = (contact: LocalContact) => {
    if (!inviteLink) {
      toast.info("Your invite link is still loading.");
      return;
    }
    const body = buildPersonalInviteMessage({
      inviterName: profile?.display_name,
      role: profile?.member_of,
      recipientName: contact.name,
      mode: "vouch",
      url: inviteLink,
    });
    if (contact.phones[0]) {
      window.location.href = buildSmsHref(contact.phones[0], body);
      return;
    }
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      void navigator.share({ title: "Join ETHER", text: body, url: inviteLink }).catch(() => {});
      return;
    }
    void navigator.clipboard.writeText(body).then(() => {
      toast.success("Personal invite copied for " + contact.name);
    });
  };

  const q = searchQuery.trim().toLowerCase();
  const filteredOnEther = useMemo(
    () =>
      q
        ? onEther.filter(
            (m) =>
              m.display_name?.toLowerCase().includes(q) ||
              m.contactName?.toLowerCase().includes(q) ||
              m.city?.toLowerCase().includes(q),
          )
        : onEther,
    [onEther, q],
  );

  const filteredToInvite = useMemo(
    () =>
      q
        ? toInvite.filter((c) => c.name.toLowerCase().includes(q))
        : toInvite.slice(0, 30),
    [toInvite, q],
  );

  return (
    <Sheet open={isOpen} onOpenChange={setIsOpen}>
      {children ? <SheetTrigger asChild>{children}</SheetTrigger> : null}
      <SheetContent
        side="right"
        className="w-full sm:max-w-md overflow-y-auto px-4 pb-8 pt-6"
      >
        <SheetHeader className="text-left pb-4 border-b border-border/70">
          <SheetTitle className="ether-title text-2xl">Find your circle</SheetTitle>
          <SheetDescription className="text-xs leading-relaxed">
            See who from your contacts is already on ETHER and send personal invites to creatives you trust.
          </SheetDescription>
        </SheetHeader>

        <div className="mt-4 space-y-5">
          {/* Privacy-safe sync action */}
          <div className="rounded-2xl border border-border/70 bg-secondary/20 p-4 space-y-3">
            <div className="flex items-start gap-2.5 text-xs text-muted-foreground">
              <ShieldCheck className="h-4 w-4 shrink-0 text-primary mt-0.5" aria-hidden="true" />
              <p>
                Contacts are hashed on your device before matching. Your address book is never uploaded or stored.
              </p>
            </div>

            {contactsSource !== "unsupported" ? (
              <Button
                type="button"
                className="w-full h-11 gap-2"
                onClick={() => void handleSyncContacts()}
                disabled={syncing}
              >
                {syncing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Users className="h-4 w-4" />
                )}
                {syncing
                  ? "Checking contacts..."
                  : hasSynced
                    ? "Refresh contacts"
                    : "Find people from contacts"}
              </Button>
            ) : (
              <form onSubmit={handleManualCheck} className="space-y-2">
                <label htmlFor="manual-contact-check" className="block text-xs font-medium text-foreground">
                  Check if a friend is on ETHER
                </label>
                <div className="flex gap-2">
                  <Input
                    id="manual-contact-check"
                    type="text"
                    placeholder="Friend's email or phone"
                    value={manualInput}
                    onChange={(e) => setManualInput(e.target.value)}
                    className="h-10 text-sm"
                  />
                  <Button
                    type="submit"
                    size="sm"
                    className="h-10 px-4 shrink-0"
                    disabled={manualChecking || !manualInput.trim()}
                  >
                    {manualChecking ? <Loader2 className="h-4 w-4 animate-spin" /> : "Check"}
                  </Button>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Full address-book sync is available in the iOS app and supported mobile browsers.
                </p>
              </form>
            )}

            {statusMessage ? (
              <p role="status" className="text-xs text-muted-foreground">
                {statusMessage}
              </p>
            ) : null}
          </div>

          {/* Contact search with voice input */}
          {(onEther.length > 0 || toInvite.length > 0) && (
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search contacts..."
                aria-label="Search contacts"
                className="h-10 pl-9 pr-11 text-sm"
              />
              <div className="absolute right-1.5 top-1/2 -translate-y-1/2">
                <VoiceMicButton
                  ariaLabel="Speak a contact name to search"
                  onTranscript={(text) => setSearchQuery(text)}
                />
              </div>
            </div>
          )}

          {/* Matched: Already on Ether */}
          {filteredOnEther.length > 0 && (
            <section aria-label="Already on ETHER" className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="mono-label text-[11px] tracking-[0.14em] text-primary">
                  ALREADY ON ETHER ({filteredOnEther.length})
                </h3>
              </div>
              <ul className="space-y-2">
                {filteredOnEther.map((member) => {
                  const connected = isFavorite(member.user_id) || member.is_favorite;
                  const initials = (member.display_name || "?").slice(0, 2).toUpperCase();
                  return (
                    <li
                      key={member.user_id}
                      className="flex items-center gap-3 rounded-xl border border-border/70 bg-card/80 p-3"
                    >
                      <Avatar className="h-10 w-10 shrink-0">
                        {member.avatar_url ? (
                          <AvatarImage src={member.avatar_url} alt={member.display_name || "Member"} />
                        ) : null}
                        <AvatarFallback>{initials}</AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-foreground">
                          {member.display_name || "ETHER member"}
                        </p>
                        <p className="truncate text-xs text-muted-foreground flex items-center gap-1">
                          {member.city_display || member.city ? (
                            <>
                              <MapPin className="h-3 w-3 shrink-0" />
                              <span className="truncate">{member.city_display || member.city}</span>
                            </>
                          ) : member.contactName ? (
                            <span className="truncate">In your contacts as {member.contactName}</span>
                          ) : null}
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant={connected ? "outline" : "default"}
                        className="h-9 shrink-0 gap-1 px-3 text-xs"
                        onClick={() => handleToggleFollow(member.user_id)}
                      >
                        {connected ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-primary" />
                            Connected
                          </>
                        ) : (
                          <>
                            <UserPlus className="h-3.5 w-3.5" />
                            Connect
                          </>
                        )}
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {/* Unmatched contacts to invite */}
          {filteredToInvite.length > 0 && (
            <section aria-label="Invite from contacts" className="space-y-2.5">
              <h3 className="mono-label text-[11px] tracking-[0.14em] text-muted-foreground">
                INVITE FROM CONTACTS ({toInvite.length})
              </h3>
              <ul className="space-y-2">
                {filteredToInvite.map((contact) => (
                  <li
                    key={contact.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-background/60 px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">{contact.name}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {contact.phones[0] || contact.emails[0]}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-9 shrink-0 gap-1.5 px-3 text-xs"
                      onClick={() => handleInviteContact(contact)}
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                      Invite
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Personal Invite Pass */}
          <PersonalInviteCard mode="vouch" />
        </div>
      </SheetContent>
    </Sheet>
  );
}
