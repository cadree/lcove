import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { getPlayerState, pausePlayer, playTrack, queueNext, seekPlayer, subscribePlayer, type PlayerState, type PlayerTrack } from "@/lib/musicPlayer";
import { partyStep } from "@/lib/listeningParty";
import { othersListening, syncStep, type HostState, type ListenCard, type Listener } from "@/lib/listenTogether";

/**
 * Live rooms for Listen together. One Realtime channel per session, shared by
 * the DM card (which only watches who is in it) and the person listening.
 * The host broadcasts position and play/pause; joiners follow. No database rows.
 */
interface Room {
  session: string;
  channel: RealtimeChannel;
  ready: boolean;
  others: Listener[];
  watchers: Set<(others: Listener[]) => void>;
  refs: number;
  onState?: (state: HostState) => void;
  onHello?: () => void;
}

export interface ListenState {
  card: ListenCard;
  role: "host" | "guest";
  others: Listener[];
  /** Joiner only: the host moved to another song or stopped. */
  waiting: boolean;
}

/** A listening party's songs, in order, and a way to get a fresh short-lived URL for one. */
export interface PartyQueue {
  /** Player ids ("track:<uuid>") in party order. */
  trackIds: string[];
  resolve: (playerId: string) => Promise<PlayerTrack | null>;
}

const rooms = new Map<string, Room>();
let active: { card: ListenCard; role: "host" | "guest"; me: Listener; stop: () => void; waiting: boolean } | null = null;
let snapshot: ListenState | null = null;
const stateListeners = new Set<(s: ListenState | null) => void>();

function publish() {
  const room = active ? rooms.get(active.card.session) : null;
  snapshot = active ? { card: active.card, role: active.role, others: room?.others ?? [], waiting: active.waiting } : null;
  for (const fn of stateListeners) fn(snapshot);
}

export function getListenState() {
  return snapshot;
}

export function subscribeListen(fn: (s: ListenState | null) => void) {
  stateListeners.add(fn);
  return () => stateListeners.delete(fn);
}

function openRoom(session: string, presenceKey: string): Room {
  const existing = rooms.get(session);
  if (existing) {
    existing.refs++;
    return existing;
  }
  const channel = supabase.channel(`listen:${session}`, {
    config: { broadcast: { self: false, ack: false }, presence: { key: presenceKey } },
  });
  const room: Room = { session, channel, ready: false, others: [], watchers: new Set(), refs: 1 };
  channel
    .on("presence", { event: "sync" }, () => {
      room.others = othersListening(channel.presenceState() as Record<string, unknown[]>, active?.me.userId ?? presenceKey);
      for (const fn of room.watchers) fn(room.others);
      if (active?.card.session === session) publish();
    })
    .on("broadcast", { event: "state" }, ({ payload }) => room.onState?.(payload as HostState))
    .on("broadcast", { event: "hello" }, () => room.onHello?.())
    .subscribe((status) => {
      room.ready = status === "SUBSCRIBED";
      if (room.ready && active?.card.session === session) {
        void channel.track(active.me);
        if (active.role === "guest") void channel.send({ type: "broadcast", event: "hello", payload: {} });
        else room.onHello?.();
      }
    });
  rooms.set(session, room);
  return room;
}

function closeRoom(session: string) {
  const room = rooms.get(session);
  if (!room) return;
  room.refs--;
  if (room.refs > 0) return;
  rooms.delete(session);
  void supabase.removeChannel(room.channel);
}

/** Watch who is listening in a session, for the DM card. */
export function watchRoom(session: string, me: string, fn: (others: Listener[]) => void) {
  const room = openRoom(session, me);
  room.watchers.add(fn);
  fn(room.others);
  return () => {
    room.watchers.delete(fn);
    closeRoom(session);
  };
}

export function leaveListening() {
  if (!active) return;
  const prev = active;
  active = null;
  prev.stop();
  const room = rooms.get(prev.card.session);
  if (room?.ready) void room.channel.untrack();
  closeRoom(prev.card.session);
  publish();
}

function hostPayload(s: PlayerState, trackIds: readonly string[]): HostState {
  const on = !!s.track && trackIds.includes(s.track.id);
  return { trackId: on ? s.track!.id : "", playing: on && s.playing, position: s.position, previewOnly: !!s.track?.previewOnly };
}

/** The track ended on its own (not a pause): within a second of the end. */
function endedNaturally(s: PlayerState) {
  return !s.playing && s.duration > 0 && s.position >= s.duration - 1;
}

/**
 * Keep the next party song queued behind the current one, so the player moves on
 * by itself (also from the lock screen). URLs are short-lived, so a prefetch older
 * than ten minutes is fetched again near the end of the song.
 */
function keepPartyQueue(party: PartyQueue) {
  let busy = false;
  let queuedAt = 0;
  // After a failed fetch, wait a little before asking again for the same song.
  let failedFor = "";
  let failedAt = 0;
  const fill = (s: PlayerState) => {
    const id = s.track?.id;
    if (!id || busy) return;
    const at = party.trackIds.indexOf(id);
    const nextId = at >= 0 ? party.trackIds[at + 1] : undefined;
    if (!nextId) return;
    const queued = s.queue[s.index + 1]?.id === nextId;
    const stale = queued && Date.now() - queuedAt > 10 * 60_000 && s.duration > 0 && s.duration - s.position < 60;
    if (queued && !stale) return;
    if (failedFor === id && Date.now() - failedAt < 30_000) return;
    busy = true;
    const failed = () => {
      busy = false;
      failedFor = id;
      failedAt = Date.now();
    };
    void party.resolve(nextId).then((next) => {
      if (!next) return failed();
      busy = false;
      if (getPlayerState().track?.id !== id) return;
      queueNext(next);
      queuedAt = Date.now();
    }, failed);
  };
  fill(getPlayerState());
  return subscribePlayer(fill);
}

/** The sharer: keep broadcasting what the shared player is doing with this track (or any song of the party). */
export function startHosting(card: ListenCard, me: Listener, party?: PartyQueue) {
  leaveListening();
  const trackIds = party?.trackIds.length ? party.trackIds : [`track:${card.trackId}`];
  const room = openRoom(card.session, me.userId);
  const stopQueue = party ? keepPartyQueue(party) : () => undefined;
  const send = () => {
    if (room.ready) void room.channel.send({ type: "broadcast", event: "state", payload: hostPayload(getPlayerState(), trackIds) });
  };
  room.onHello = send;
  let last = getPlayerState();
  const stopFollowing = subscribePlayer((s) => {
    const jumped = Math.abs(s.position - last.position) > 1.5;
    if (s.playing !== last.playing || s.track?.id !== last.track?.id || jumped) send();
    last = s;
  });
  const beat = setInterval(() => {
    if (getPlayerState().playing) send();
  }, 2000);
  active = {
    card,
    role: "host",
    me,
    waiting: false,
    stop: () => {
      stopFollowing();
      stopQueue();
      clearInterval(beat);
      room.onHello = undefined;
    },
  };
  if (room.ready) {
    void room.channel.track(me);
    send();
  }
  publish();
}

/**
 * The friend: start the track inside the tap (so the browser allows sound),
 * then follow the host. Pausing or playing something else leaves the session.
 * In a listening party the friend also follows the host from song to song.
 */
export function joinListening(card: ListenCard, me: Listener, track: PlayerTrack, party?: PartyQueue) {
  leaveListening();
  void playTrack(track);
  const room = openRoom(card.session, me.userId);
  const partyIds = party?.trackIds ?? [];
  const stopQueue = party ? keepPartyQueue(party) : () => undefined;
  // The song we should be on; it moves when the host moves within the party.
  let current = track;
  let switching = "";
  // Media events arrive a moment after we act on them; anything within this window is ours, not the listener's.
  let appliedAt = 0;
  const OWN_EVENT_MS = 1500;
  let hostPlaying = true;
  let lastHost: { state: HostState; at: number } | null = null;
  const switchTo = (trackId: string) => {
    if (!party || switching === trackId) return;
    switching = trackId;
    void party.resolve(trackId).then((next) => {
      if (switching !== trackId) return;
      switching = "";
      if (!next || !active || active.role !== "guest") return;
      current = next;
      appliedAt = Date.now();
      void playTrack(next).then(() => {
        // Catch up with where the host is now, allowing for the time the URL took.
        const host = lastHost;
        if (host && host.state.trackId === next.id) {
          appliedAt = Date.now();
          seekPlayer(host.state.position + (host.state.playing ? (Date.now() - host.at) / 1000 : 0));
          if (!host.state.playing) pausePlayer();
        }
      });
    }, () => {
      if (switching === trackId) switching = "";
    });
  };
  room.onState = (host) => {
    if (!active || active.role !== "guest") return;
    lastHost = { state: host, at: Date.now() };
    const s = getPlayerState();
    hostPlaying = host.playing;
    if (party) {
      const step = partyStep(s.track?.id ?? null, host, partyIds);
      if (step.kind === "switch") {
        if (active.waiting) {
          active.waiting = false;
          publish();
        }
        switchTo(step.trackId);
        return;
      }
      switching = "";
    }
    const step = syncStep({ playing: s.playing, position: s.position, trackId: s.track?.id ?? null }, host.trackId ? host : { ...host, trackId: "\u0000" });
    const waiting = step.switched || !host.trackId;
    if (active.waiting !== waiting) {
      active.waiting = waiting;
      publish();
    }
    if (waiting) {
      if (s.playing) {
        appliedAt = Date.now();
        pausePlayer();
      }
      return;
    }
    if (step.seek !== null || step.play !== null) appliedAt = Date.now();
    if (step.seek !== null) seekPlayer(step.seek);
    if (step.play === true) void playTrack(current);
    if (step.play === false) pausePlayer();
  };
  let last = getPlayerState();
  const stopFollowing = subscribePlayer((s) => {
    const id = s.track?.id;
    // In a party, moving to another party song (ours or the queue's) is still the party.
    if (party && id && id !== current.id && partyIds.includes(id)) current = s.track!;
    const leftTrack = id !== current.id;
    const pausedByHand = last.playing && !s.playing && !endedNaturally(s) && Date.now() - appliedAt > OWN_EVENT_MS && hostPlaying && !active?.waiting;
    last = s;
    if ((leftTrack || pausedByHand) && active?.role === "guest") leaveListening();
  });
  active = {
    card,
    role: "guest",
    me,
    waiting: false,
    stop: () => {
      stopFollowing();
      stopQueue();
      room.onState = undefined;
    },
  };
  if (room.ready) {
    void room.channel.track(me);
    void room.channel.send({ type: "broadcast", event: "hello", payload: {} });
  }
  publish();
}
