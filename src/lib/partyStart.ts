/**
 * Starting a listening party, shared by the party screen and the sync harness.
 * Each call must run inside a tap, or after primePlayer() ran inside one.
 */
import { joinListening, startHosting, type PartyQueue } from "@/lib/listenRealtime";
import { playTrack, seekPlayer, type PlayerTrack } from "@/lib/musicPlayer";
import { scheduleStep } from "@/lib/listeningParty";
import type { ListenCard, Listener } from "@/lib/listenTogether";

export interface PartySchedule {
  startsAt: string;
  durations: readonly (number | null)[];
}

const live = (s?: PartySchedule) => !!s && Date.now() >= Date.parse(s.startsAt);

/** A scheduled party runs on the clock: whoever starts late lands where the set is now. */
export async function catchUpToSchedule(schedule: PartySchedule, queue: PartyQueue) {
  const step = scheduleStep(schedule.startsAt, Date.now(), schedule.durations);
  if (!step || "done" in step) return;
  if (step.index > 0) {
    const track = await queue.resolve(queue.trackIds[step.index]).catch(() => null);
    if (!track) return;
    await playTrack(track);
  }
  const again = scheduleStep(schedule.startsAt, Date.now(), schedule.durations);
  if (again && !("done" in again) && again.position > 1) seekPlayer(again.position);
}

export function hostParty(card: ListenCard, me: Listener, opening: PlayerTrack, queue: PartyQueue, schedule?: PartySchedule) {
  void playTrack(opening);
  startHosting(card, me, queue);
  if (schedule && live(schedule)) void catchUpToSchedule(schedule, queue);
}

/** With the host here, their heartbeat sets the place; without them, the clock does. */
export function joinParty(card: ListenCard, me: Listener, opening: PlayerTrack, queue: PartyQueue, opts: { schedule?: PartySchedule; hostHere: boolean }) {
  joinListening(card, me, opening, queue);
  if (opts.schedule && live(opts.schedule) && !opts.hostHere) void catchUpToSchedule(opts.schedule, queue);
}
