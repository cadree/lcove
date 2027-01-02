import assert from "node:assert/strict";
import test from "node:test";
import {
  etherCardPreview,
  messageNoticePreview,
} from "../../supabase/functions/_shared/ether-card-preview.mjs";

/** Shape of the 29 Nov 2026 invite Rezza received (session 09bd2855, title Alone). */
const REZZA_INVITE =
  'ether-card:{"kind":"listen","session":"09bd2855-8788-4972-a97d-88128838e38c","hostId":"db971d12-6b59-4cca-af17-96adc6cd486a","source":"ether","title":"Alone","artist":"Cadre","href":"/profile/x/music","trackId":"t1","party":"09bd2855-8788-4972-a97d-88128838e38c","partyKind":"track"}';

function leakedPushBody(content: string) {
  // Previous server path: flatten and slice to 140, which is what iOS showed.
  const flat = content.replace(/\s+/g, " ").trim();
  return flat.length > 140 ? flat.slice(0, 140) : flat;
}

test("lock-screen push: raw ether-card body before, human preview after", () => {
  const before = { title: "Cadre", body: leakedPushBody(REZZA_INVITE) };
  const after = { title: "Cadre", body: messageNoticePreview({ content: REZZA_INVITE }) };

  assert.match(before.body, /^ether-card:\{"kind":"listen"/);
  assert.ok(before.body.includes("session"));
  assert.ok(before.body.includes("09bd2855"));
  assert.ok(before.body.includes("hostId"));
  assert.equal(before.body.length, 140);

  assert.equal(after.body, "invited you to a listening party: Alone");
  assert.equal(after.body.includes("ether-card"), false);
  assert.equal(after.body.includes("09bd2855"), false);
  assert.equal(after.body.includes("db971"), false);
  assert.equal(after.body.includes("hostId"), false);
  assert.equal(after.body.includes("{"), false);
});

test("other card kinds stay human and never echo JSON or IDs", () => {
  assert.equal(
    etherCardPreview('ether-card:{"kind":"listen","title":"Neon Dreams","source":"ether"}'),
    "shared a song: Neon Dreams",
  );
  assert.equal(etherCardPreview('ether-card:{"kind":"post","title":"Golden hour"}'), "sent a post: Golden hour");
  assert.equal(etherCardPreview('ether-card:{"kind":"story","title":"Set stills"}'), "shared a story: Set stills");
  assert.equal(etherCardPreview('ether-card:{"kind":"reel","title":"Cut"}'), "shared a reel: Cut");
  assert.equal(etherCardPreview('ether-card:{"kind":"project","title":"Open Studio"}'), "shared a project: Open Studio");
  assert.equal(etherCardPreview('ether-card:{"kind":"profile","title":"Ada"}'), "shared a profile: Ada");
  assert.equal(etherCardPreview('ether-card:{"kind":"weird","title":"X","session":"09bd2855-8788-4972-a97d-88128838e38c"}'), "sent you something");
  assert.equal(etherCardPreview("ether-card:{not json"), "sent you something");
  assert.equal(etherCardPreview("See you tonight"), null);
  const uuidTitle = etherCardPreview('ether-card:{"kind":"listen","party":"p","title":"09bd2855-8788-4972-a97d-88128838e38c"}');
  assert.equal(uuidTitle, "invited you to a listening party");
  const hrefTitle = etherCardPreview('ether-card:{"kind":"post","title":"/profile/db971d12-6b59-4cca-af17-96adc6cd486a"}');
  assert.equal(hrefTitle, "sent a post");
});

test("a written note is used when it is safe, and media still has a fallback", () => {
  assert.equal(etherCardPreview(`Can't wait\n${REZZA_INVITE}`), "Can't wait");
  assert.equal(messageNoticePreview({ content: "  ", media_type: "video" }), "Sent a video");
  assert.equal(messageNoticePreview({ content: "Meet me at the studio" }), "Meet me at the studio");
});
