/**
 * Listening parties: one host and invited guests hear the host's own songs, or a
 * whole album, in sync. Access is decided by the database and a short-lived URL
 * from party-track-url; nothing here unlocks anything.
 */
import type { HostState, ListenCard } from "./listenTogether.ts";
import { messagePreview, splitShareMessage } from "./shareCard.ts";

export interface PartyTrack {
  id: string;
  title: string;
  artist: string;
  cover: string | null;
  duration: number | null;
}

export interface PartyGuest {
  user_id: string;
  name: string;
  avatar: string | null;
}

export interface PartyView {
  id: string;
  kind: "track" | "album";
  title: string;
  host_id: string;
  host_name: string;
  host_avatar: string | null;
  open: boolean;
  ended_at: string | null;
  expires_at: string;
  created_at: string;
  starts_at?: string | null;
  starts_tz?: string | null;
  conversation_id?: string | null;
  tracks: PartyTrack[];
  guests: PartyGuest[];
}

export const partyPlayerId = (trackId: string) => `track:${trackId}`;

/** Read the RPC payload defensively; anything malformed is dropped. */
export function parsePartyView(raw: unknown): PartyView | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string" || typeof r.title !== "string" || typeof r.host_id !== "string") return null;
  const str = (v: unknown) => (typeof v === "string" ? v : null);
  const tracks = Array.isArray(r.tracks)
    ? (r.tracks as Record<string, unknown>[]).filter((t) => t && typeof t.id === "string" && typeof t.title === "string").map((t) => ({
        id: t.id as string,
        title: t.title as string,
        artist: str(t.artist) ?? "Artist",
        cover: str(t.cover) && /^https:\/\//.test(t.cover as string) ? (t.cover as string) : null,
        duration: typeof t.duration === "number" && t.duration > 0 ? t.duration : null,
      }))
    : [];
  const guests = Array.isArray(r.guests)
    ? (r.guests as Record<string, unknown>[]).filter((g) => g && typeof g.user_id === "string").map((g) => ({
        user_id: g.user_id as string,
        name: str(g.name) ?? "Member",
        avatar: str(g.avatar),
      }))
    : [];
  return {
    id: r.id,
    kind: r.kind === "album" ? "album" : "track",
    title: r.title,
    host_id: r.host_id,
    host_name: str(r.host_name) ?? "Artist",
    host_avatar: str(r.host_avatar),
    open: r.open === true,
    ended_at: str(r.ended_at),
    expires_at: str(r.expires_at) ?? new Date(0).toISOString(),
    created_at: str(r.created_at) ?? new Date(0).toISOString(),
    starts_at: str(r.starts_at),
    starts_tz: str(r.starts_tz),
    conversation_id: str(r.conversation_id),
    tracks,
    guests,
  };
}

/** The chat card for a party. The first song rides along so older app builds still show a normal card. */
export function partyCard(input: {
  partyId: string;
  kind: "track" | "album";
  hostId: string;
  title: string;
  artist: string;
  artwork?: string | null;
  firstTrackId: string;
  startsAt?: string | null;
}): ListenCard {
  return {
    kind: "listen",
    session: input.partyId,
    hostId: input.hostId,
    source: "ether",
    title: input.title.slice(0, 200),
    artist: input.artist.slice(0, 200),
    artwork: input.artwork && /^https:\/\//.test(input.artwork) ? input.artwork : null,
    trackId: input.firstTrackId,
    href: `/party/${input.partyId}`,
    party: input.partyId,
    partyKind: input.kind,
    ...(input.startsAt ? { startsAt: input.startsAt } : {}),
  };
}

export type PartyStep = { kind: "wait" } | { kind: "follow" } | { kind: "switch"; trackId: string };

/**
 * What a guest does with one host heartbeat: follow the same song, switch to the
 * host's new party song (skip or next track), or wait when the host is on
 * something outside the party.
 */
export function partyStep(localTrackId: string | null, host: HostState, partyIds: readonly string[]): PartyStep {
  if (!host.trackId) return { kind: "wait" };
  if (host.trackId === localTrackId) return { kind: "follow" };
  return partyIds.includes(host.trackId) ? { kind: "switch", trackId: host.trackId } : { kind: "wait" };
}

/** A party song's display line, for the player and lock screen. */
export function partyArtistLine(track: PartyTrack, view: Pick<PartyView, "host_name">): string {
  return track.artist || view.host_name;
}

export function partyGuestCount(view: Pick<PartyView, "guests">): string {
  const n = view.guests.length;
  return `${n} ${n === 1 ? "guest" : "guests"}`;
}

/** Hosted songs of an album in album order (linked releases cannot be in a party). */
export function albumPartyTracks(keys: readonly string[]): string[] {
  return keys.filter((k) => k.startsWith("track:")).map((k) => k.slice("track:".length));
}

export const DOORS_MS = 15 * 60 * 1000;

/** Where a scheduled party is: no start time, before the doors, doors open (15 min ahead), or live. */
export type PartyPhase = "unscheduled" | "early" | "doors" | "live";
export function partyPhase(startsAt: string | null | undefined, now: number): PartyPhase {
  const at = startsAt ? Date.parse(startsAt) : NaN;
  if (!Number.isFinite(at)) return "unscheduled";
  if (now >= at) return "live";
  return now >= at - DOORS_MS ? "doors" : "early";
}

export const JOIN_LISTENING_PARTY_LABEL = "Join listening party";

/** Label on the invite card button. */
export function partyInviteButtonLabel(opts: { isHost: boolean; inThis: boolean }): string {
  if (opts.isHost) return "Open party";
  if (opts.inThis) return "Back to party";
  return JOIN_LISTENING_PARTY_LABEL;
}

/** Guest can start listening now: the party is open, and it is live or has no start time. */
export function partyIsJoinableNow(view: Pick<PartyView, "open" | "starts_at"> | null | undefined, now: number): boolean {
  if (!view?.open) return false;
  const phase = partyPhase(view.starts_at, now);
  return phase === "unscheduled" || phase === "live";
}

/** "2d 3h", "1h 05m", "4m 09s", "12s". */
export function countdownLabel(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
  if (m > 0) return `${m}m ${String(sec).padStart(2, "0")}s`;
  return `${sec}s`;
}

const FALLBACK_SONG_SECONDS = 210;

/**
 * Where everyone should be, by the clock, in a scheduled party with no host
 * heartbeat: which song and how far in. Songs with no known length count as
 * 3.5 minutes. Null before the start; done after the last song.
 */
export function scheduleStep(startsAt: string | null | undefined, now: number, durations: readonly (number | null)[]): { index: number; position: number } | { done: true } | null {
  const at = startsAt ? Date.parse(startsAt) : NaN;
  if (!Number.isFinite(at) || now < at || durations.length === 0) return null;
  let left = (now - at) / 1000;
  for (let i = 0; i < durations.length; i++) {
    const len = durations[i] && durations[i]! > 0 ? durations[i]! : FALLBACK_SONG_SECONDS;
    if (left < len) return { index: i, position: left };
    left -= len;
  }
  return { done: true };
}

/** Earliest and latest start a host may pick, as values for a datetime-local input (local time). */
export function startTimeBounds(now: number): { min: string; max: string } {
  const local = (ms: number) => {
    const d = new Date(ms);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  return { min: local(now + 5 * 60_000), max: local(now + 30 * 86400_000 - 60_000) };
}

/** A datetime-local value to an ISO instant, or null if it is not 5 minutes to 30 days ahead. */
export function parseStartTime(value: string, now: number): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const ms = new Date(value).getTime();
  if (!Number.isFinite(ms) || ms < now + 4 * 60_000 || ms > now + 30 * 86400_000) return null;
  return new Date(ms).toISOString();
}

/** One line of the inline party chat: plain text as is, a shared card as its short label (or its note), never the raw card payload. */
export function partyChatLine(content: string | null, hasMedia: boolean): { text: string; card: boolean } {
  const label = messagePreview(content);
  if (label) return { text: splitShareMessage(content).note ?? label, card: true };
  return { text: content ?? (hasMedia ? "Sent a photo" : ""), card: false };
}
