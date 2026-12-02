import { useEffect, useRef, useState } from "react";
import { Info } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import PageLayout from "@/components/layout/PageLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InlineError } from "@/components/ui/inline-error";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { EtherCardIntro } from "@/components/profile/EtherCardIntro";
import { EtherIdFace, monthName } from "@/components/profile/EtherIdFace";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { openInSafari } from "@/lib/externalCheckout";
import { isIosApp } from "@/lib/platform";
import { shotSessionEnabled } from "@/lib/shotSession";
import {
  MEMBER_OF_HINT,
  MEMBER_OF_LIMIT,
  PASSION_TITLE_HINT,
  PASSION_TITLE_LIMIT,
  birthdayError,
  memberOfError,
  normalizeMemberOf,
  normalizePassionTitle,
  normalizeUsername,
  passionTitleError,
  stripLeadingAt,
  usernameError,
  verifyUrl,
  walletButtonVisible,
  type EtherIdCard,
} from "@/lib/etherId";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { callRpc } from "@/lib/rpc";
import { AFTER_WELCOME_PATH } from "@/lib/firstRun";
import {
  CARD_INTRO_ABOUT,
  CARD_INTRO_REVEAL_MS,
  afterCardSave,
  hasSeenCardIntro,
  markCardIntroSeen,
  shouldAutoShowCardIntro,
} from "@/lib/cardIntro";

const SHOT_CARD: EtherIdCard = {
  display_name: "Cadre Wallace",
  username: "cadre",
  avatar_url: null,
  status: "Active",
  member_since: "2026-10-01",
  member_since_label: "October 2026",
  passion: "Creative Director",
  peer_review_average: 4.5,
  peer_review_count: 2,
  peer_review_label: "4.5 average · 2 reviews",
  projects_completed: 2,
  projects_label: "2 completed",
  birthday_label: "March 4",
  birthday_note: "self-reported",
  show_birthday: true,
  birthday_month: 3,
  birthday_day: 4,
  member_of: null,
  city: "Los Angeles",
  token: "eid1.shot.1.signature",
  verify_path: "/id/v/shot-active",
};

async function loadCard(): Promise<EtherIdCard | null> {
  if (shotSessionEnabled()) return SHOT_CARD;
  const { data, error } = await supabase.rpc("get_my_ether_id");
  if (error) throw error;
  return (data as unknown as EtherIdCard | null) ?? null;
}

export default function EtherId() {
  const { session } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const setupMode = searchParams.get('setup') === '1';
  const [walletOpened, setWalletOpened] = useState(false);
  const [introOpen, setIntroOpen] = useState(false);
  const [revealing, setRevealing] = useState(false);
  const cardFaceRef = useRef<HTMLDivElement>(null);
  const autoIntroStarted = useRef(false);
  // Card saved without Apple Wallet: go to Explore once the intro is dismissed.
  const exploreAfterIntro = useRef(false);
  useEffect(() => {
    document.body.classList.add("ether-id-page");
    return () => document.body.classList.remove("ether-id-page");
  }, []);
  const queryClient = useQueryClient();
  const shot = shotSessionEnabled();
  const passionRef = useRef<HTMLInputElement>(null);
  const usernameRef = useRef<HTMLInputElement>(null);
  const usernameBlockRef = useRef<HTMLDivElement>(null);
  const cardQuery = useQuery({ queryKey: ["ether-id"], queryFn: loadCard });
  const walletQuery = useQuery({
    queryKey: ["ether-id-wallet"],
    enabled: !shot,
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke("ether-id-pass", {
        body: { action: "status" },
      });
      if (error) return { configured: false };
      return { configured: Boolean((data as { configured?: boolean } | null)?.configured) };
    },
  });
  const card = cardQuery.data;
  const familcyStatus = useQuery({
    queryKey: ['familcy-welcome', session?.user.id],
    enabled: Boolean(session?.user.id && setupMode),
    queryFn: () => callRpc<{ needs_setup: boolean; card_registered: boolean }>('get_my_familcy_welcome_status'),
  });
  const cardRegistered = setupMode && Boolean(familcyStatus.data?.card_registered);
  const completeWelcome = useMutation({
    mutationFn: () => callRpc<void>('complete_my_familcy_welcome'),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['familcy-welcome', session?.user.id] });
      navigate(AFTER_WELCOME_PATH, { replace: true });
    },
    onError: (error: Error) => toast.error(error.message || 'Could not finish card setup'),
  });
  const [username, setUsername] = useState<string | null>(null);
  const [usernameIssue, setUsernameIssue] = useState<string | null>(null);
  const [passionTitle, setPassionTitle] = useState<string | null>(null);
  const [memberOf, setMemberOf] = useState<string | null>(null);
  const [month, setMonth] = useState<number | null>(null);
  const [day, setDay] = useState<number | null>(null);
  const [showBirthday, setShowBirthday] = useState<boolean | null>(null);
  const usernameValue = username ?? card?.username ?? "";
  const passionValue = passionTitle ?? card?.passion ?? "";
  const memberOfValue = memberOf ?? card?.member_of ?? "";
  const monthValue = month ?? card?.birthday_month ?? null;
  const dayValue = day ?? card?.birthday_day ?? null;
  const showValue = showBirthday ?? card?.show_birthday ?? false;

  const revealUsernameField = () => {
    usernameRef.current?.focus({ preventScroll: true });
    usernameBlockRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
    const keepVisible = () => {
      const block = usernameBlockRef.current;
      const vv = window.visualViewport;
      if (!block || !vv) return;
      const rect = block.getBoundingClientRect();
      const nav = document.querySelector("nav.tab-bar");
      const navTop = nav ? nav.getBoundingClientRect().top : vv.height + vv.offsetTop;
      const limit = Math.min(vv.height + vv.offsetTop, navTop) - 12;
      if (rect.bottom > limit) {
        window.scrollBy({ top: rect.bottom - limit, left: 0, behavior: "smooth" });
      }
    };
    window.setTimeout(keepVisible, 300);
    window.visualViewport?.addEventListener("resize", keepVisible, { once: true });
  };

  const save = useMutation({
    mutationFn: async () => {
      const nameError = usernameError(usernameValue);
      const titleError = passionTitleError(passionValue);
      const dateError = birthdayError(monthValue, dayValue);
      const ofError = memberOfError(memberOfValue);
      if (setupMode && (!normalizeUsername(usernameValue) || !normalizePassionTitle(passionValue))) {
        throw new Error('Add your username and creative passion to register your ETHER Card.');
      }
      if (nameError || titleError || dateError || ofError) {
        throw new Error(nameError || titleError || dateError || ofError || "Check the card");
      }
      if (shot) return;
      const { data: userData } = await supabase.auth.getUser();
      const userId = userData.user?.id;
      if (!userId) throw new Error("Sign in to save your Ether ID");
      const { error } = await supabase
        .from("profiles")
        .update({
          username: normalizeUsername(usernameValue) || null,
          passion_title: normalizePassionTitle(passionValue),
          member_of: normalizeMemberOf(memberOfValue),
          birthday_month: monthValue,
          birthday_day: dayValue,
          show_birthday: Boolean(showValue && monthValue && dayValue),
        })
        .eq("user_id", userId);
      if (error) throw error;
      if (setupMode && familcyStatus.data?.needs_setup) {
        if (!familcyStatus.data.card_registered) await callRpc<void>('register_my_ether_card');
        // The welcome is finished the moment the card exists, so leaving this
        // screen (Apple Wallet, a tab, closing the app) can never bounce back.
        await callRpc<void>('complete_my_familcy_welcome');
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["ether-id"] });
      if (setupMode) await queryClient.invalidateQueries({ queryKey: ['familcy-welcome', session?.user.id] });
      toast.success(setupMode ? 'ETHER Card registered' : 'Ether ID updated');
      // Without Apple Wallet there is nothing left on this screen: go meet people,
      // after the one-time card intro has been shown and dismissed.
      const next = afterCardSave({
        setupMode,
        walletVisible: showWallet,
        introSeen: hasSeenCardIntro(window.localStorage, session?.user.id),
      });
      if (next === "explore") navigate(AFTER_WELCOME_PATH, { replace: true });
      if (next === "explore-after-intro") exploreAfterIntro.current = true;
    },
    onError: (error: Error) => {
      toast.error(error.message || "Could not update Ether ID");
    },
  });

  const refresh = useMutation({
    mutationFn: async () => {
      if (shot) return;
      const { error } = await supabase.rpc("refresh_my_ether_id_token");
      if (error) throw error;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["ether-id"] });
      toast.success("Verification code refreshed");
    },
    onError: () => toast.error("Could not refresh the code"),
  });

  const addToWallet = async () => {
    if (!session?.access_token) {
      toast.error("Sign in to add this card to Apple Wallet");
      return;
    }
    let passUrl = "";
    try {
      const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/ether-id-pass`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ action: "link" }),
      });
      if (!response.ok) {
        toast.error("Could not build the Apple Wallet pass");
        return;
      }
      const payload = (await response.json()) as { url?: string };
      passUrl = payload.url ?? "";
    } catch {
      toast.error("Could not build the Apple Wallet pass");
      return;
    }
    if (!passUrl) {
      toast.error("Could not build the Apple Wallet pass");
      return;
    }
    try {
      if (isIosApp()) {
        await openInSafari(passUrl);
        setWalletOpened(true);
        return;
      }
      setWalletOpened(true);
      window.location.assign(passUrl);
    } catch {
      toast.error("Could not open Apple Wallet");
    }
  };

  const href = card ? verifyUrl(window.location.origin, card.verify_path) : "";
  const showWallet = walletButtonVisible(shot ? false : walletQuery.data?.configured);
  const walletReady = shot || walletQuery.isFetched || walletQuery.isError;
  const hasCard = Boolean(card);
  const shouldAutoIntro = shouldAutoShowCardIntro(window.localStorage, {
    userId: session?.user.id,
    setupMode,
    cardRegistered,
  });

  useEffect(() => {
    if (!hasCard || !shouldAutoIntro || !walletReady || autoIntroStarted.current) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // The save button sits below the form, so bring the card up before it spins.
    cardFaceRef.current?.scrollIntoView({ block: "center", behavior: reduced ? "auto" : "smooth" });
    if (reduced) {
      autoIntroStarted.current = true;
      setIntroOpen(true);
      return;
    }
    setRevealing(true);
    const timer = window.setTimeout(() => {
      autoIntroStarted.current = true;
      setRevealing(false);
      setIntroOpen(true);
    }, CARD_INTRO_REVEAL_MS);
    return () => {
      window.clearTimeout(timer);
      setRevealing(false);
    };
  }, [hasCard, shouldAutoIntro, walletReady]);

  const closeIntro = (open: boolean) => {
    setIntroOpen(open);
    if (open) return;
    markCardIntroSeen(window.localStorage, session?.user.id);
    if (exploreAfterIntro.current) {
      exploreAfterIntro.current = false;
      navigate(AFTER_WELCOME_PATH, { replace: true });
    }
  };

  const viewCard = () => {
    // "View your card" means stay here; Continue to Explore is below the form.
    exploreAfterIntro.current = false;
    cardFaceRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  };

  return (
    <PageLayout bleed>
      <div className="px-6 pb-24 pt-6">
        <PageHeader
          eyebrow={setupMode ? 'Familcy · Card setup' : 'Member'}
          title={setupMode ? 'Register your ETHER Card' : 'Ether ID'}
          description={setupMode ? (showWallet ? 'Save your username and passion, then add your card to Apple Wallet.' : 'Save your username and passion to register your card.') : 'Your card. The verify page reads status live.'}
          showMore={false}
        />
        {cardQuery.isLoading && <p className="text-sm text-muted-foreground">Loading your card…</p>}
        {cardQuery.isError && <p className="text-sm text-destructive">Could not load your Ether ID.</p>}
        {card && (
          <>
            <div className="min-w-0 max-w-full" ref={cardFaceRef}>
              <EtherIdFace
                card={card}
                verifyHref={href}
                reveal={revealing}
                onEditPassion={() => {
                  passionRef.current?.focus();
                  passionRef.current?.scrollIntoView({ block: "center" });
                }}
              />
            </div>
            <div className="mt-4 flex flex-col gap-2">
              <Button
                type="button"
                variant="ghost"
                className="min-h-11 justify-center"
                onClick={() => setIntroOpen(true)}
                data-testid="ether-card-intro-info"
              >
                <Info className="h-4 w-4" />
                {CARD_INTRO_ABOUT}
              </Button>
              <Button type="button" variant="outline" className="min-h-11" onClick={() => refresh.mutate()} disabled={refresh.isPending}>
                Refresh code
              </Button>
              {!setupMode && showWallet && (
                <Button type="button" className="min-h-11" onClick={() => void addToWallet()}>
                  Add to Apple Wallet
                </Button>
              )}
            </div>

            <form
              className="mt-8 space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                const nameError = usernameError(usernameValue);
                setUsernameIssue(nameError);
                if (nameError) {
                  revealUsernameField();
                  return;
                }
                save.mutate();
              }}
            >
              <div
                ref={usernameBlockRef}
                className="space-y-2 scroll-mb-[calc(7rem+env(safe-area-inset-bottom,0px))]"
              >
                <Label htmlFor="ether-username">Username</Label>
                <Input
                  id="ether-username"
                  ref={usernameRef}
                  value={usernameValue}
                  onChange={(event) => {
                    const next = stripLeadingAt(event.target.value);
                    setUsername(next);
                    setUsernameIssue((current) => (current ? usernameError(next) : null));
                  }}
                  autoCapitalize="none"
                  autoCorrect="off"
                  placeholder="name"
                  className={cn(
                    "min-h-11",
                    usernameIssue && "border-destructive focus-visible:border-destructive focus-visible:ring-destructive/30",
                  )}
                  aria-invalid={usernameIssue ? true : undefined}
                  aria-describedby={usernameIssue ? "ether-username-error" : undefined}
                />
                <InlineError id="ether-username-error" message={usernameIssue} />
                <p className="text-sm text-muted-foreground">Shown as @{normalizeUsername(usernameValue) || "username"}.</p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="ether-passion">Passion</Label>
                <Input
                  id="ether-passion"
                  ref={passionRef}
                  value={passionValue}
                  maxLength={PASSION_TITLE_LIMIT}
                  onChange={(event) => setPassionTitle(event.target.value)}
                  placeholder="Filmmaker"
                  className="min-h-11"
                />
                <p className="text-sm text-muted-foreground">{PASSION_TITLE_HINT}</p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="ether-member-of">Member of</Label>
                <Input
                  id="ether-member-of"
                  value={memberOfValue}
                  maxLength={MEMBER_OF_LIMIT}
                  onChange={(event) => setMemberOf(event.target.value)}
                  placeholder="LCOVE"
                  className="min-h-11"
                />
                <p className="text-sm text-muted-foreground">{MEMBER_OF_HINT}</p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="ether-birthday-month">Birthday</Label>
                <div className="flex gap-2">
                  <select
                    id="ether-birthday-month"
                    className="min-h-11 flex-1 rounded-md border border-input bg-background px-3 text-sm"
                    value={monthValue ?? ""}
                    onChange={(event) => setMonth(event.target.value ? Number(event.target.value) : null)}
                  >
                    <option value="">Month</option>
                    {Array.from({ length: 12 }, (_, index) => (
                      <option key={index + 1} value={index + 1}>{monthName(index + 1)}</option>
                    ))}
                  </select>
                  <select
                    id="ether-birthday-day"
                    aria-label="Birthday day"
                    className="min-h-11 w-24 rounded-md border border-input bg-background px-3 text-sm"
                    value={dayValue ?? ""}
                    onChange={(event) => setDay(event.target.value ? Number(event.target.value) : null)}
                  >
                    <option value="">Day</option>
                    {Array.from({ length: 31 }, (_, index) => (
                      <option key={index + 1} value={index + 1}>{index + 1}</option>
                    ))}
                  </select>
                </div>
                <p className="text-sm text-muted-foreground">
                  Month and day only. Self-reported. This is not age verification.
                </p>
                <div className="flex min-h-11 items-center justify-between gap-3">
                  <Label htmlFor="ether-show-birthday">Show on my Ether ID</Label>
                  <Switch
                    id="ether-show-birthday"
                    checked={showValue}
                    onCheckedChange={setShowBirthday}
                    disabled={monthValue == null || dayValue == null}
                  />
                </div>
              </div>
              <Button type="submit" className="min-h-11 w-full" disabled={save.isPending}>
                {save.isPending ? 'Saving…' : setupMode ? (cardRegistered ? 'Update ETHER Card' : 'Register ETHER Card') : 'Save'}
              </Button>
            </form>
            {setupMode && cardRegistered && (
              <section className="mt-8 space-y-3 rounded-2xl border border-border p-5" aria-label="Your next step">
                {showWallet ? (
                  <>
                    <Button type="button" className="min-h-12 w-full" onClick={() => void addToWallet()}>
                      {walletOpened ? 'Open Apple Wallet again' : 'Add to Apple Wallet'}
                    </Button>
                    <p className="text-xs text-muted-foreground">Apple Wallet opens outside ETHER. Return here after adding your card.</p>
                  </>
                ) : (
                  <p className="text-sm text-muted-foreground">Apple Wallet is not available for this card on your device yet. Your ETHER Card is registered and available here.</p>
                )}
                <Button type="button" variant={showWallet ? 'outline' : 'default'} className="min-h-12 w-full"
                  disabled={completeWelcome.isPending} onClick={() => completeWelcome.mutate()}>
                  {completeWelcome.isPending ? 'Entering ETHER…' : 'Continue to Explore'}
                </Button>
              </section>
            )}
            {setupMode && familcyStatus.isError && (
              <p role="alert" className="mt-4 text-sm text-destructive">Card registration could not be verified. Please reload the page.</p>
            )}
          </>
        )}
      </div>
      <EtherCardIntro
        open={introOpen}
        onOpenChange={closeIntro}
        walletVisible={showWallet}
        onAddToWallet={() => void addToWallet()}
        onViewCard={viewCard}
      />
    </PageLayout>
  );
}
