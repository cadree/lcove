import assert from "node:assert/strict";
import test from "node:test";
import { albumPartyTracks, parsePartyView, partyChatLine, partyArtistLine, partyCard, partyGuestCount, partyInviteButtonLabel, partyIsJoinableNow, partyStep } from "./listeningParty.ts";
import { decodeListenCard, encodeListenCard, listenFallbackText } from "./listenTogether.ts";
import { messagePreview } from "./shareCard.ts";
import { partyUrlTtlSeconds } from "../../supabase/functions/_shared/listening-party.mjs";

const PARTY = "0b6f6c3e-2222-4c4c-9c9c-123456789abc";

test("party card round-trips through a chat message and keeps the first song for older builds", () => {
  const card = partyCard({ partyId: PARTY, kind: "album", hostId: "u-host", title: "Night Drive", artist: "Nova Lane", artwork: "https://x.supabase.co/c.jpg", firstTrackId: "t1" });
  const back = decodeListenCard(encodeListenCard(card));
  assert.ok(back);
  assert.equal(back.party, PARTY);
  assert.equal(back.partyKind, "album");
  assert.equal(back.trackId, "t1");
  assert.equal(back.href, `/party/${PARTY}`);
  assert.equal(back.source, "ether");
  assert.equal(listenFallbackText(back), "Listening party: Night Drive by Nova Lane");
  assert.equal(messagePreview(encodeListenCard(card)), "invited you to a listening party: Night Drive");
});

test("party card drops unsafe artwork and a forged party id", () => {
  const card = partyCard({ partyId: PARTY, kind: "track", hostId: "h", title: "x".repeat(300), artist: "A", artwork: "javascript:alert(1)", firstTrackId: "t1" });
  assert.equal(card.artwork, null);
  assert.equal(card.title.length, 200);
  const forged = decodeListenCard(encodeListenCard({ ...card, party: "../../admin" }));
  assert.ok(forged);
  assert.equal(forged.party, undefined, "a non-uuid party id is ignored, the card stays a plain song card");
});

test("scheduled start survives decoding only when it is a real time", () => {
  const card = partyCard({ partyId: PARTY, kind: "track", hostId: "h", title: "T", artist: "A", firstTrackId: "t1", startsAt: "2026-12-01T20:00:00.000Z" });
  assert.equal(decodeListenCard(encodeListenCard(card))?.startsAt, "2026-12-01T20:00:00.000Z");
  assert.equal(decodeListenCard(encodeListenCard({ ...card, startsAt: "soon" }))?.startsAt, undefined);
});

test("partyStep follows, switches within the party, and waits outside it", () => {
  const ids = ["track:a", "track:b", "track:c"];
  assert.deepEqual(partyStep("track:a", { trackId: "track:a", playing: true, position: 3, previewOnly: false }, ids), { kind: "follow" });
  assert.deepEqual(partyStep("track:a", { trackId: "track:b", playing: true, position: 0, previewOnly: false }, ids), { kind: "switch", trackId: "track:b" });
  assert.deepEqual(partyStep(null, { trackId: "track:c", playing: false, position: 10, previewOnly: false }, ids), { kind: "switch", trackId: "track:c" });
  assert.deepEqual(partyStep("track:a", { trackId: "track:zzz", playing: true, position: 0, previewOnly: false }, ids), { kind: "wait" });
  assert.deepEqual(partyStep("track:a", { trackId: "", playing: false, position: 0, previewOnly: false }, ids), { kind: "wait" });
});

test("parsePartyView keeps only safe, well-formed fields", () => {
  const view = parsePartyView({
    id: PARTY, kind: "album", title: "Night Drive", host_id: "h", host_name: "Nova", host_avatar: null, open: true,
    ended_at: null, expires_at: "2026-11-29T10:00:00Z", created_at: "2026-11-28T22:00:00Z",
    tracks: [{ id: "a", title: "One", artist: "Nova", cover: "http://insecure/x.jpg", duration: 200, audio_file_path: "h/secret.mp3" }, { title: "no id" }],
    guests: [{ user_id: "g1", name: "Ari", avatar: null }, { name: "no id" }],
  });
  assert.ok(view);
  assert.equal(view.tracks.length, 1);
  assert.equal(view.tracks[0].cover, null);
  assert.equal("audio_file_path" in view.tracks[0], false);
  assert.equal(view.guests.length, 1);
  assert.equal(partyGuestCount(view), "1 guest");
  assert.equal(partyArtistLine({ ...view.tracks[0], artist: "" }, view), "Nova");
  assert.equal(parsePartyView(null), null);
  assert.equal(parsePartyView({ id: 1 }), null);
});

test("album parties use hosted songs only, in album order", () => {
  assert.deepEqual(albumPartyTracks(["track:b", "release:spotify:1", "track:a"]), ["b", "a"]);
});

test("guest song URLs are short-lived and never outlive the party", () => {
  const now = Date.parse("2026-11-28T22:00:00Z");
  const in12h = "2026-11-29T10:00:00Z";
  assert.equal(partyUrlTtlSeconds(200, in12h, now), 800);
  assert.equal(partyUrlTtlSeconds(10, in12h, now), 610);
  assert.equal(partyUrlTtlSeconds(7200, in12h, now), 3600, "capped at an hour");
  assert.equal(partyUrlTtlSeconds(null, in12h, now), 2400, "unknown length assumes 30 minutes");
  assert.equal(partyUrlTtlSeconds(200, "2026-11-28T22:05:00Z", now), 300, "ends with the party");
  assert.equal(partyUrlTtlSeconds(200, "2026-11-28T21:59:00Z", now), 0, "closed party gets nothing");
  assert.equal(partyUrlTtlSeconds(200, "not a date", now), 0);
});

import { countdownLabel, parseStartTime, partyPhase, scheduleStep, startTimeBounds } from "./listeningParty.ts";

test("party phase: early, doors (15 min ahead), live", () => {
  const start = "2026-12-01T20:00:00.000Z";
  const at = Date.parse(start);
  assert.equal(partyPhase(null, at), "unscheduled");
  assert.equal(partyPhase(start, at - 16 * 60_000), "early");
  assert.equal(partyPhase(start, at - 15 * 60_000), "doors");
  assert.equal(partyPhase(start, at - 1), "doors");
  assert.equal(partyPhase(start, at), "live");
});

test("countdown labels", () => {
  assert.equal(countdownLabel(2 * 86400_000 + 3 * 3600_000 + 5), "2d 3h");
  assert.equal(countdownLabel(3600_000 + 5 * 60_000), "1h 05m");
  assert.equal(countdownLabel(4 * 60_000 + 9_000), "4m 09s");
  assert.equal(countdownLabel(11_200), "12s");
  assert.equal(countdownLabel(-5), "0s");
});

test("scheduleStep walks the songs by the clock", () => {
  const start = "2026-12-01T20:00:00.000Z";
  const at = Date.parse(start);
  assert.equal(scheduleStep(start, at - 1000, [100, 100]), null);
  assert.deepEqual(scheduleStep(start, at + 30_000, [100, 100]), { index: 0, position: 30 });
  assert.deepEqual(scheduleStep(start, at + 130_000, [100, 100]), { index: 1, position: 30 });
  assert.deepEqual(scheduleStep(start, at + 250_000, [100, 100]), { done: true });
  assert.deepEqual(scheduleStep(start, at + 220_000, [null, 100]), { index: 1, position: 10 }, "unknown length counts as 210 s");
  assert.equal(scheduleStep(null, at, [100]), null);
});

test("start time input: bounds and parsing", () => {
  const now = new Date(2026, 10, 28, 20, 0).getTime();
  const b = startTimeBounds(now);
  assert.equal(b.min, "2026-11-28T20:05");
  assert.equal(parseStartTime("2026-11-28T21:30", now), new Date(2026, 10, 28, 21, 30).toISOString());
  assert.equal(parseStartTime("2026-11-28T20:01", now), null, "too soon");
  assert.equal(parseStartTime("2027-01-28T20:00", now), null, "too far");
  assert.equal(parseStartTime("tomorrow", now), null);
});

test("party chat shows text as is and never the raw card payload", () => {
  const card = encodeListenCard(partyCard({ partyId: PARTY, kind: "album", hostId: "h", title: "Night Drive", artist: "A", firstTrackId: "t1" }));
  assert.deepEqual(partyChatLine(card, false), { text: "invited you to a listening party: Night Drive", card: true });
  assert.deepEqual(partyChatLine(`Tonight at 9\n${card}`, false), { text: "Tonight at 9", card: true });
  assert.deepEqual(partyChatLine("see you there", false), { text: "see you there", card: false });
  assert.deepEqual(partyChatLine(null, true), { text: "Sent a photo", card: false });
  const view = parsePartyView({ id: PARTY, kind: "track", title: "T", host_id: "h", host_name: "H", open: true, tracks: [], guests: [], conversation_id: "c1" });
  assert.equal(view?.conversation_id, "c1");
});

test("the invite button says Join listening party for a guest", () => {
  assert.equal(partyInviteButtonLabel({ isHost: false, inThis: false }), "Join listening party");
  assert.equal(partyInviteButtonLabel({ isHost: true, inThis: false }), "Open party");
  assert.equal(partyInviteButtonLabel({ isHost: false, inThis: true }), "Back to party");
});

test("a guest can join an open unscheduled or live party, not an ended or early one", () => {
  const now = Date.parse("2026-11-29T17:22:00Z");
  assert.equal(partyIsJoinableNow({ open: true, starts_at: null }, now), true);
  assert.equal(partyIsJoinableNow({ open: true, starts_at: "2026-11-29T17:00:00Z" }, now), true);
  assert.equal(partyIsJoinableNow({ open: true, starts_at: "2026-11-29T18:00:00Z" }, now), false);
  assert.equal(partyIsJoinableNow({ open: false, starts_at: null }, now), false);
  assert.equal(partyPhase(null, now), "unscheduled");
});
