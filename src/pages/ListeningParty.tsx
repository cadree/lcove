import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { CalendarClock, Check, Headphones, Loader2, LogOut, Pause, Play, SkipBack, SkipForward, Square } from "lucide-react";
import { toast } from "sonner";
import PageLayout from "@/components/layout/PageLayout";
import { BackButton } from "@/components/navigation/BackButton";
import { Button } from "@/components/ui/button";
import { ListeningNow } from "@/components/music/ListeningNow";
import { PartyChat } from "@/components/music/PartyChat";
import { useListenMe } from "@/hooks/useListenMe";
import { useListenState, useRoomListeners } from "@/hooks/useListenTogether";
import { useMusicPlayer } from "@/hooks/useMusicPlayer";
import { partyQueue, useEndListeningParty, useListeningParty, usePartyOpeningTrack } from "@/hooks/useListeningParty";
import { countdownLabel, JOIN_LISTENING_PARTY_LABEL, partyCard, partyGuestCount, partyPhase, partyPlayerId, scheduleStep, type PartyView } from "@/lib/listeningParty";
import { leaveListening } from "@/lib/listenRealtime";
import { hostParty, joinParty } from "@/lib/partyStart";
import { formatTime, pausePlayer, playTrack, primePlayer, togglePlayer } from "@/lib/musicPlayer";

/** A listening party: the songs, who is here, and Join (guests) or the controls (host). */
const ListeningParty = () => {
  const { partyId } = useParams<{ partyId: string }>();
  const party = useListeningParty(partyId);
  const view = party.data ?? null;
  return (
    <PageLayout showNotificationBell={false}>
      <div className="mx-auto w-full max-w-xl px-4 pb-12" data-testid="listening-party-page">
        <div className="sticky top-0 z-20 -mx-4 flex items-center gap-2 bg-background/85 px-4 py-2 backdrop-blur-md">
          <BackButton fallback="/messages" />
          <p className="flex-1 truncate text-sm font-medium text-foreground">Listening party</p>
        </div>
        {party.isLoading ? (
          <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
        ) : !view ? (
          <p className="py-16 text-center text-sm text-muted-foreground" data-testid="party-missing">
            This listening party is not available. Only the host and the people they invited can open it.
          </p>
        ) : (
          <PartyBody view={view} />
        )}
      </div>
    </PageLayout>
  );
};

function useNow(ms: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

const startLabel = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export function PartyBody({ view }: { view: PartyView }) {
  const me = useListenMe();
  const live = useListenState();
  const player = useMusicPlayer();
  const others = useRoomListeners(view.id, me?.userId);
  const isHost = me?.userId === view.host_id;
  const inThis = live?.card.session === view.id;
  const hostHere = isHost || others.some((o) => o.userId === view.host_id);
  const queue = useMemo(() => partyQueue(view), [view]);
  const card = useMemo(
    () => partyCard({ partyId: view.id, kind: view.kind, hostId: view.host_id, title: view.title, artist: view.host_name, artwork: view.tracks[0]?.cover ?? null, firstTrackId: view.tracks[0]?.id ?? view.id }),
    [view],
  );
  const now = useNow(1000);
  const phase = partyPhase(view.starts_at, now);
  const scheduled = phase !== "unscheduled";
  const doorsOpen = phase === "unscheduled" || phase === "doors" || phase === "live";
  const opening = usePartyOpeningTrack(view, !!me && !inThis && doorsOpen);
  const end = useEndListeningParty(view.id);
  const [busyTrack, setBusyTrack] = useState<string | null>(null);
  // "I'll be there": unlocks sound inside the tap so the party can start by itself on time.
  const [ready, setReady] = useState(false);
  const autoStarted = useRef(false);
  const durations = useMemo(() => view.tracks.map((t) => t.duration), [view.tracks]);
  const clock = scheduled ? scheduleStep(view.starts_at, now, durations) : null;
  const setDone = !!clock && "done" in clock;

  // A closed party stops here too (guests can no longer get song URLs).
  useEffect(() => {
    if (!view.open && inThis) {
      leaveListening();
      pausePlayer();
    }
  }, [view.open, inThis]);

  const currentId = inThis && player.track && queue.trackIds.includes(player.track.id) ? player.track.id : null;
  const currentIndex = currentId ? queue.trackIds.indexOf(currentId) : -1;

  const schedule = scheduled && view.starts_at ? { startsAt: view.starts_at, durations } : undefined;
  const start = () => {
    if (!me || !opening.data) return;
    hostParty(card, me, opening.data, queue, schedule);
  };
  const join = () => {
    if (!me || !opening.data) return;
    joinParty(card, me, opening.data, queue, { schedule, hostHere });
  };
  const getReady = () => {
    primePlayer();
    setReady(true);
  };
  useEffect(() => {
    if (inThis || autoStarted.current || !opening.data || !me || !view.open || setDone) return;
    if (isHost) {
      if (!ready || phase !== "live") return;
      autoStarted.current = true;
      start();
      return;
    }
    // Unscheduled parties are already "on" once the host is live; join without a second tap.
    const canJoin = phase === "live" || (phase === "unscheduled" && hostHere);
    if (!canJoin) return;
    autoStarted.current = true;
    join();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fire once when the start time arrives or the host is live
  }, [ready, phase, inThis, opening.data, me, view.open, setDone, isHost, hostHere]);
  const playAt = async (index: number) => {
    const id = queue.trackIds[index];
    if (!id || !isHost || !inThis) return;
    setBusyTrack(id);
    try {
      const track = await queue.resolve(id);
      if (track) await playTrack(track);
    } catch {
      toast.error("Could not load that song");
    } finally {
      setBusyTrack(null);
    }
  };
  const endParty = async () => {
    if (!window.confirm("End the listening party for everyone?")) return;
    try {
      await end.mutateAsync();
      leaveListening();
      pausePlayer();
    } catch {
      toast.error("Could not end the party");
    }
  };

  const cover = view.tracks[0]?.cover;
  const statusLine = !view.open
    ? "This party has ended."
    : scheduled && phase !== "live" && !inThis
      ? null
      : setDone && !inThis && !hostHere
        ? "The scheduled set has finished."
        : isHost
      ? inThis ? (others.length ? null : "Live. Waiting for your guests.") : "Ready when you are."
      : inThis ? (hostHere ? null : "The host stepped away. You will sync when they are back.") : hostHere ? "The host is live." : scheduled ? "The party is on. Join to listen in sync." : `Waiting for ${view.host_name} to start.`;

  return (
    <div className="space-y-6 pt-4">
      <header className="flex flex-col items-center text-center">
        <span className="block h-40 w-40 overflow-hidden rounded-[28px] border border-border bg-card shadow-lg">
          {cover ? <img src={cover} alt="" className="h-full w-full object-cover" /> : <Headphones className="m-14 h-12 w-12 text-muted-foreground" />}
        </span>
        <span className="mono-label mt-4 text-[10px] text-muted-foreground">{view.kind === "album" ? `Album party · ${view.tracks.length} songs` : "Song party"}</span>
        <h1 className="mt-1 max-w-full break-words font-display text-[30px] leading-tight text-foreground" data-testid="party-title">{view.title}</h1>
        <p className="mt-0.5 text-sm text-muted-foreground">Hosted by {view.host_name} · {partyGuestCount(view)}</p>
      </header>

      <section className="rounded-[20px] border border-border bg-card p-4" aria-label="Party status" data-testid="party-status">
        {view.open && scheduled && phase !== "live" && view.starts_at && (
          <div className="mb-3" data-testid="party-countdown">
            <p className="mono-label flex items-center gap-1.5 text-[10px] text-muted-foreground"><CalendarClock className="h-3.5 w-3.5" /> {startLabel(view.starts_at)}</p>
            <p className="mt-1 font-display text-[28px] leading-none text-foreground">Starts in {countdownLabel(Date.parse(view.starts_at) - now)}</p>
            <p className="mt-2 text-xs leading-snug text-muted-foreground">
              {ready
                ? "You're set. Keep Ether open and the party starts by itself, in sync with everyone."
                : phase === "doors" ? "Doors are open. Tap below so the music can start by itself on time." : "Doors open 15 minutes before the start. You will get a reminder when it begins."}
            </p>
          </div>
        )}
        <div className="min-h-5">
          {others.length > 0 ? <ListeningNow others={others} tone="light" label={others.length === 1 ? `${others[0].name} is here` : `${others[0].name} and ${others.length - 1} more are here`} /> : null}
          {statusLine && <p className="text-sm text-muted-foreground">{statusLine}</p>}
        </div>
        {inThis && player.track && (
          <p className="mt-2 truncate text-sm font-semibold text-foreground" data-testid="party-now-playing">
            Now playing: {player.track.title}
          </p>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          {view.open && scheduled && phase !== "live" && !inThis && (
            <Button className="min-h-11 flex-1" variant={ready ? "outline" : "default"} disabled={ready} onClick={getReady} data-testid="party-ready">
              {ready ? <><Check className="mr-2 h-4 w-4" /> Ready</> : <><Headphones className="mr-2 h-4 w-4" /> I'll be there</>}
            </Button>
          )}
          {view.open && isHost && !inThis && (!scheduled || phase === "live") && (
            <Button className="min-h-11 flex-1" disabled={!opening.data} onClick={start} data-testid="party-start">
              {opening.isLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Headphones className="mr-2 h-4 w-4" />} Start the party
            </Button>
          )}
          {view.open && isHost && inThis && (
            <>
              <Button variant="outline" size="icon" className="h-11 w-11" aria-label="Previous song" disabled={currentIndex <= 0} onClick={() => playAt(currentIndex - 1)}>
                <SkipBack className="h-4 w-4" />
              </Button>
              <Button size="icon" className="h-11 w-11" aria-label={player.playing ? "Pause for everyone" : "Play for everyone"} onClick={togglePlayer} data-testid="party-toggle">
                {player.playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              </Button>
              <Button variant="outline" size="icon" className="h-11 w-11" aria-label="Next song" disabled={currentIndex < 0 || currentIndex >= queue.trackIds.length - 1} onClick={() => playAt(currentIndex + 1)} data-testid="party-next">
                <SkipForward className="h-4 w-4" />
              </Button>
              <Button variant="outline" className="min-h-11 flex-1" onClick={leaveListening}>
                <LogOut className="mr-2 h-4 w-4" /> Stop sharing
              </Button>
            </>
          )}
          {view.open && !isHost && !inThis && (!scheduled || phase === "live") && (
            <Button className="min-h-11 flex-1" disabled={!opening.data || (scheduled ? setDone && !hostHere : !hostHere)} onClick={join} data-testid="party-join">
              {opening.isLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Headphones className="mr-2 h-4 w-4" />} {JOIN_LISTENING_PARTY_LABEL}
            </Button>
          )}
          {view.open && !isHost && inThis && (
            <Button variant="outline" className="min-h-11 flex-1" onClick={leaveListening} data-testid="party-leave">
              <LogOut className="mr-2 h-4 w-4" /> Leave
            </Button>
          )}
        </div>
        {opening.isError && view.open && <p className="mt-2 text-xs text-destructive">Could not load the music. Pull to refresh or try again in a moment.</p>}
        {view.open && !isHost && <p className="mt-2 text-[11px] leading-snug text-muted-foreground">Full songs play only during this party. Keep listening while you move around the app.</p>}
      </section>

      <section aria-label="Songs">
        <h2 className="mb-2 text-[15px] font-semibold text-foreground">{view.kind === "album" ? "Songs" : "Song"}</h2>
        <ol className="space-y-1">
          {view.tracks.map((t, i) => {
            const on = currentId === partyPlayerId(t.id);
            const canTap = isHost && inThis && view.open;
            return (
              <li key={t.id}>
                <button
                  type="button"
                  disabled={!canTap || busyTrack !== null}
                  onClick={() => playAt(i)}
                  aria-current={on ? "true" : undefined}
                  className={`flex min-h-12 w-full items-center gap-3 rounded-[14px] px-2 text-left ${on ? "bg-foreground/10" : ""} disabled:cursor-default`}
                  data-testid="party-track"
                >
                  <span className="w-6 shrink-0 text-center text-xs tabular-nums text-muted-foreground">{busyTrack === partyPlayerId(t.id) ? <Loader2 className="mx-auto h-3.5 w-3.5 animate-spin" /> : on ? <Headphones className="mx-auto h-3.5 w-3.5 text-foreground" /> : i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate text-sm ${on ? "font-bold text-foreground" : "font-semibold text-foreground"}`}>{t.title}</span>
                    <span className="block truncate text-xs text-muted-foreground">{t.artist}</span>
                  </span>
                  {t.duration ? <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{formatTime(t.duration)}</span> : null}
                </button>
              </li>
            );
          })}
        </ol>
      </section>

      {view.conversation_id && <PartyChat conversationId={view.conversation_id} />}

      {view.guests.length > 0 && (
        <section aria-label="Guests">
          <h2 className="mb-2 text-[15px] font-semibold text-foreground">Invited</h2>
          <ul className="flex flex-wrap gap-2">
            {[{ user_id: view.host_id, name: view.host_name, avatar: view.host_avatar }, ...view.guests].map((g) => {
              const here = g.user_id === me?.userId ? inThis : others.some((o) => o.userId === g.user_id);
              return (
                <li key={g.user_id} className={`flex min-h-9 max-w-full items-center gap-1.5 rounded-full border px-2.5 text-xs ${here ? "border-foreground text-foreground" : "border-border text-muted-foreground"}`}>
                  {g.avatar ? <img src={g.avatar} alt="" className="h-5 w-5 rounded-full object-cover" /> : <span className="flex h-5 w-5 items-center justify-center rounded-full bg-muted text-[10px]">{g.name.slice(0, 1)}</span>}
                  <span className="truncate">{g.user_id === view.host_id ? `${g.name} (host)` : g.name}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {isHost && view.open && (
        <Button variant="ghost" className="min-h-11 w-full text-destructive" onClick={endParty} disabled={end.isPending} data-testid="party-end">
          <Square className="mr-2 h-4 w-4" /> End the party
        </Button>
      )}
    </div>
  );
}

export default ListeningParty;
