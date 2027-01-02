import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, Headphones, Link2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/contexts/AuthContext";
import { useConversations } from "@/hooks/useConversations";
import { useCreateListeningParty } from "@/hooks/useListeningParty";
import { shareLink } from "@/lib/shareLink";
import { parseStartTime, startTimeBounds } from "@/lib/listeningParty";

export interface ShareMusicTarget {
  kind: "track" | "album";
  title: string;
  artist: string;
  artwork: string | null;
  /** Hosted song ids, in order (an album's linked releases are left out). */
  trackIds: string[];
  sectionId?: string | null;
  linkUrl: string;
}

const MAX_CHATS = 20;

/**
 * Share one of my hosted songs or albums: send the link anywhere, or invite Ether
 * members from my chats to a listening party where they hear the full songs
 * with me, only for the party.
 */
export function ShareMusicSheet({ target, onOpenChange }: { target: ShareMusicTarget | null; onOpenChange: (open: boolean) => void }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { conversations, isLoading } = useConversations();
  const create = useCreateListeningParty();
  const [query, setQuery] = useState("");
  const [note, setNote] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [when, setWhen] = useState<"now" | "later">("now");
  const [startValue, setStartValue] = useState("");
  const bounds = useMemo(() => startTimeBounds(Date.now()), [when]); // eslint-disable-line react-hooks/exhaustive-deps -- refresh the window when the picker opens

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return conversations.filter((c) => !needle || labelFor(c, user?.id).toLowerCase().includes(needle));
  }, [conversations, query, user?.id]);

  const close = () => {
    setPicked([]);
    setNote("");
    setQuery("");
    setError(null);
    setWhen("now");
    setStartValue("");
    onOpenChange(false);
  };

  const toggle = (id: string) => {
    setError(null);
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= MAX_CHATS ? p : [...p, id]));
  };

  const send = async () => {
    if (!user || !target || picked.length === 0) return;
    setError(null);
    const startsAt = when === "later" ? parseStartTime(startValue, Date.now()) : null;
    if (when === "later" && !startsAt) {
      setError("Pick a start time at least 5 minutes from now and within 30 days.");
      return;
    }
    try {
      const result = await create.mutateAsync({
        hostId: user.id,
        kind: target.kind,
        title: target.title,
        artist: target.artist,
        artwork: target.artwork,
        trackIds: target.trackIds,
        sectionId: target.sectionId,
        conversationIds: picked,
        note,
        startsAt,
      });
      if (startsAt && !result.invited) toast.error("The party is set, but the invite notices did not go out. The chat cards are there.");
      if (result.failed.length) toast.error(`Could not post the invite in ${result.failed.length} ${result.failed.length === 1 ? "chat" : "chats"}`);
      else toast.success(picked.length === 1 ? "Invite sent" : `Invites sent to ${picked.length} chats`);
      close();
      navigate(`/party/${result.partyId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start the listening party");
    }
  };

  const noun = target?.kind === "album" ? "album" : "song";

  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-h-[92dvh] max-w-md gap-0 overflow-y-auto border-border bg-background p-0" data-testid="share-music-sheet">
        <div className="border-b border-border px-5 pb-4 pt-5">
          <DialogTitle className="ether-title text-left text-3xl">Share</DialogTitle>
          <DialogDescription className="mt-1 truncate text-sm text-muted-foreground">{target ? `${target.title} · ${target.artist}` : ""}</DialogDescription>
        </div>
        <div className="space-y-4 px-5 py-4">
          <Button
            type="button"
            variant="outline"
            className="min-h-11 w-full"
            data-testid="share-music-link"
            onClick={() => target && shareLink({ title: target.title, text: target.artist, url: target.linkUrl })}
          >
            <Link2 className="mr-2 h-4 w-4" /> Share link
          </Button>

          <section aria-labelledby="party-heading" className="space-y-3">
            <div>
              <h3 id="party-heading" className="flex items-center gap-2 font-body text-sm font-extrabold text-foreground">
                <Headphones className="h-4 w-4" /> Listening party
              </h3>
              <p className="mt-1 text-xs leading-snug text-muted-foreground">
                Pick chats to invite. Everyone in them can hear the full {noun} with you, in sync, while the party is open. It does not unlock downloads or keep the {noun} for them.
              </p>
            </div>
            <div role="radiogroup" aria-label="When" className="grid grid-cols-2 gap-2">
              {(["now", "later"] as const).map((id) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={when === id}
                  onClick={() => { setWhen(id); setError(null); }}
                  className={`min-h-11 rounded-[14px] border px-3 text-sm font-semibold ${when === id ? "border-foreground bg-foreground text-background" : "border-border bg-card text-foreground"}`}
                  data-testid={`party-when-${id}`}
                >
                  {id === "now" ? "Start now" : "Pick a time"}
                </button>
              ))}
            </div>
            {when === "later" && (
              <label className="block space-y-1">
                <span className="text-xs text-muted-foreground">Start time (your time zone). Everyone gets a notice now and a reminder when it starts.</span>
                <Input
                  type="datetime-local"
                  value={startValue}
                  min={bounds.min}
                  max={bounds.max}
                  onChange={(e) => { setStartValue(e.target.value); setError(null); }}
                  className="min-h-11"
                  aria-label="Start time"
                  data-testid="party-start-time"
                />
              </label>
            )}
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a note" aria-label="Note" className="min-h-11" maxLength={300} />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search chats" aria-label="Search chats" className="min-h-11" />
            <div className="max-h-64 space-y-2 overflow-y-auto" role="group" aria-label="Chats to invite">
              {isLoading && (
                <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
              )}
              {!isLoading && rows.length === 0 && (
                <p className="rounded-[14px] border border-border bg-card px-3 py-6 text-center text-sm text-muted-foreground">
                  No chats yet. Start one in Messages, then invite them here.
                </p>
              )}
              {rows.map((c) => {
                const on = picked.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    onClick={() => toggle(c.id)}
                    className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-[14px] border px-3 text-left text-foreground ${on ? "border-foreground bg-foreground/10" : "border-border bg-card"}`}
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-body text-sm font-extrabold">{labelFor(c, user?.id)}</span>
                      <span className="mono-label text-[9px] text-muted-foreground">{c.type === "group" ? "Group" : "Direct"}</span>
                    </span>
                    <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${on ? "border-foreground bg-foreground text-background" : "border-border"}`}>
                      {on && <Check className="h-3.5 w-3.5" />}
                    </span>
                  </button>
                );
              })}
            </div>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <Button type="button" className="min-h-11 w-full" disabled={picked.length === 0 || create.isPending} onClick={send} data-testid="share-music-send">
              {create.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Headphones className="mr-2 h-4 w-4" />}
              {picked.length === 0 ? "Pick chats to invite" : `${when === "later" ? "Schedule and invite" : "Start party and invite"} ${picked.length} ${picked.length === 1 ? "chat" : "chats"}`}
            </Button>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function labelFor(
  conversation: { type: string; name: string | null; participants?: { user_id: string; profile?: { display_name: string | null } | null }[] },
  userId?: string,
) {
  if (conversation.type === "group") return conversation.name || "Group";
  const other = conversation.participants?.find((person) => person.user_id !== userId);
  return other?.profile?.display_name || "Direct chat";
}
