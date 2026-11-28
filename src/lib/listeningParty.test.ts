import assert from "node:assert/strict";
import test from "node:test";
import { albumPartyTracks, parsePartyView, partyArtistLine, partyCard, partyGuestCount, partyStep } from "./listeningParty.ts";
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
  assert.equal(messagePreview(encodeListenCard(card)), "Listening party");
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
