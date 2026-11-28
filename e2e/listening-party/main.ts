import { getListenState, joinListening, leaveListening, startHosting, type PartyQueue } from "@/lib/listenRealtime";
import { getPlayerState, playTrack, primePlayer, seekPlayer, togglePlayer, type PlayerTrack } from "@/lib/musicPlayer";
import { hostParty, joinParty, type PartySchedule } from "@/lib/partyStart";
import { partyCard, partyPlayerId } from "@/lib/listeningParty";

const q = new URLSearchParams(location.search);
const session = q.get("party")!;
const who = q.get("who")!;
const HOST = "harness-host";
const SONGS = ["0a0a0a0a-0000-4000-8000-00000000000a", "0b0b0b0b-0000-4000-8000-00000000000b", "0c0c0c0c-0000-4000-8000-00000000000c"];
let resolves = 0;
const track = (id: string): PlayerTrack => ({ id, title: `Song ${id.slice(-1).toUpperCase()}`, artist: "Harness", src: `/${id.slice(-1)}.wav`, artistUserId: HOST });
const queue: PartyQueue = {
  trackIds: SONGS.map(partyPlayerId),
  // Stands in for party-track-url, with a network-like delay.
  resolve: async (id) => {
    resolves++;
    await new Promise((r) => setTimeout(r, 300));
    return track(id);
  },
};
const card = partyCard({ partyId: session, kind: "album", hostId: HOST, title: "Harness album", artist: "Harness", firstTrackId: SONGS[0] });
const me = { userId: who === "host" ? HOST : `harness-${who}`, name: who, avatar: null };

// Scheduled mode (?start=ISO): the same start code the party screen uses.
const startsAt = q.get("start");
const schedule: PartySchedule | undefined = startsAt ? { startsAt, durations: [90, 90, 90] } : undefined;
const opening = track(partyPlayerId(SONGS[0]));
const hostHere = () => (getListenState()?.others ?? []).some((o) => o.userId === HOST);
let ready = false;
let autoStarted = false;
document.getElementById("host")!.onclick = () => {
  if (schedule) hostParty(card, me, opening, queue, schedule);
  else {
    void playTrack(opening);
    startHosting(card, me, queue);
  }
};
document.getElementById("join")!.onclick = () => {
  if (schedule) joinParty(card, me, opening, queue, { schedule, hostHere: hostHere() });
  else joinListening(card, me, opening, queue);
};
document.getElementById("ready")!.onclick = () => {
  primePlayer();
  ready = true;
};
setInterval(() => {
  if (!schedule || !ready || autoStarted || Date.now() < Date.parse(schedule.startsAt)) return;
  autoStarted = true;
  if (who === "host") hostParty(card, me, opening, queue, schedule);
  else joinParty(card, me, opening, queue, { schedule, hostHere: hostHere() });
}, 250);

const skip = async (dir: number) => {
  const s = getPlayerState();
  const at = queue.trackIds.indexOf(s.track?.id ?? "");
  const next = queue.trackIds[at + dir];
  if (next) await playTrack((await queue.resolve(next))!);
};

// Count corrections (seeks) the follower makes, to prove it settles instead of fighting the host.
let seeks = 0;
let watched: HTMLAudioElement | null = null;
const watchSeeks = () => {
  const el = document.querySelector<HTMLAudioElement>("audio[data-ether-player]");
  if (el && el !== watched) {
    watched = el;
    el.addEventListener("seeking", () => seeks++);
  }
};

Object.assign(window, {
  harness: {
    next: () => skip(1),
    prev: () => skip(-1),
    toggle: () => togglePlayer(),
    seek: (s: number) => seekPlayer(s),
    leave: () => leaveListening(),
    state: () => {
      watchSeeks();
      const p = getPlayerState();
      const l = getListenState();
      return {
        at: Date.now(),
        trackId: p.track?.id ?? null,
        queue: p.queue.map((t) => t.id),
        playing: p.playing,
        position: p.position,
        inParty: l?.card.session === session,
        role: l?.role ?? null,
        waiting: l?.waiting ?? null,
        others: (l?.others ?? []).map((o) => o.userId).sort(),
        resolves,
        seeks,
        ready,
        autoStarted,
      };
    },
  },
});
setInterval(() => {
  document.getElementById("out")!.textContent = JSON.stringify((window as unknown as { harness: { state: () => unknown } }).harness.state(), null, 1);
}, 500);
