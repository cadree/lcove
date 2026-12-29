import test from "node:test";
import assert from "node:assert/strict";
import {
  buildPersonalInviteMessage,
  buildSmsHref,
  hashContactIdentifier,
  normalizeContactEmail,
  normalizeContactPhone,
  partitionMatchedContacts,
  prepareContactLookup,
} from "./contactMatch.ts";

test("normalizeContactEmail trims, lowercases, and rejects invalid addresses", () => {
  assert.equal(normalizeContactEmail("  Maya.Lin@Example.COM "), "maya.lin@example.com");
  assert.equal(normalizeContactEmail("not-an-email"), null);
  assert.equal(normalizeContactEmail("a@nodot"), null);
  assert.equal(normalizeContactEmail(""), null);
  assert.equal(normalizeContactEmail(null), null);
});

test("normalizeContactPhone normalizes US 10/11-digit and international numbers", () => {
  assert.equal(normalizeContactPhone("(404) 555-0199"), "+14045550199");
  assert.equal(normalizeContactPhone("1-404-555-0199"), "+14045550199");
  assert.equal(normalizeContactPhone("+44 20 7946 0958"), "+442079460958");
  assert.equal(normalizeContactPhone("12345"), null);
  assert.equal(normalizeContactPhone(""), null);
});

test("hashContactIdentifier produces deterministic 64-char domain-separated SHA-256 hex", async () => {
  const emailHash = await hashContactIdentifier("email", "maya@example.com");
  const phoneHash = await hashContactIdentifier("phone", "+14045550199");
  assert.ok(emailHash && /^[a-f0-9]{64}$/.test(emailHash));
  assert.ok(phoneHash && /^[a-f0-9]{64}$/.test(phoneHash));
  assert.notEqual(emailHash, phoneHash);
  assert.equal(emailHash, await hashContactIdentifier("email", "maya@example.com"));
  assert.equal(await hashContactIdentifier("email", null), null);
});

test("prepareContactLookup and partitionMatchedContacts match by hash without leaking raw values", async () => {
  const contacts = [
    { id: "c1", name: "Maya Lin", emails: ["MAYA@example.com"], phones: ["404-555-0199"] },
    { id: "c2", name: "Jordan Cole", emails: ["jordan@studio.co"], phones: [] },
    { id: "c3", name: "No Info", emails: [], phones: [] },
  ];
  const lookup = await prepareContactLookup(contacts);
  assert.equal(lookup.hashes.length, 3);
  for (const h of lookup.hashes) {
    assert.match(h, /^[a-f0-9]{64}$/);
  }

  const mayaEmailHash = (await hashContactIdentifier("email", "maya@example.com"))!;
  const { onEther, toInvite } = partitionMatchedContacts(
    contacts,
    [
      {
        matched_hash: mayaEmailHash,
        user_id: "u-maya",
        display_name: "Maya Lin",
        avatar_url: null,
        city: "Atlanta",
        city_display: "Atlanta, GA",
        member_of: "Studio North",
        is_favorite: false,
      },
    ],
    lookup,
  );

  assert.equal(onEther.length, 1);
  assert.equal(onEther[0].user_id, "u-maya");
  assert.equal(onEther[0].contactName, "Maya Lin");
  assert.equal(toInvite.length, 1);
  assert.equal(toInvite[0].id, "c2");
});

test("buildPersonalInviteMessage and buildSmsHref include inviter identity and referral URL", () => {
  const url = "https://etherbylcove.com/auth?tab=join&ref=abc123";
  const msg = buildPersonalInviteMessage({
    inviterName: "Maya Lin",
    role: "Photography",
    recipientName: "Jordan Cole",
    mode: "vouch",
    url,
  });
  assert.ok(msg.startsWith("Hey Jordan,"));
  assert.ok(msg.includes("Maya Lin (Photography)"));
  assert.ok(msg.includes(url));

  const sms = buildSmsHref("(404) 555-0199", msg);
  assert.ok(sms.startsWith("sms:4045550199?&body="));
});
