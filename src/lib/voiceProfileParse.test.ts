import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeSpokenEmail,
  normalizeSpokenHandle,
  parseVoiceProfileIntro,
} from "./voiceProfileParse.ts";

test("parseVoiceProfileIntro parses name, role, and city from one sentence", () => {
  const parsed = parseVoiceProfileIntro("I'm Maya, a photographer in Atlanta");
  assert.equal(parsed.displayName, "Maya");
  assert.deepEqual(parsed.passions, ["Photography"]);
  assert.equal(parsed.city, "Atlanta");
});

test("parseVoiceProfileIntro parses full name, multiple crafts, and based-in city", () => {
  const parsed = parseVoiceProfileIntro(
    "My name is Jordan Lee, I do music production and filmmaking based in Los Angeles",
  );
  assert.equal(parsed.displayName, "Jordan Lee");
  assert.deepEqual(parsed.passions, ["Music Production", "Filmmaking"]);
  assert.equal(parsed.city, "Los Angeles");
});

test("parseVoiceProfileIntro parses greeting, collective, and from-city", () => {
  const parsed = parseVoiceProfileIntro(
    "Hey I'm Sam from New York, fashion designer and stylist with Studio North",
  );
  assert.equal(parsed.displayName, "Sam");
  assert.equal(parsed.city, "New York");
  assert.equal(parsed.memberOf, "Studio North");
  assert.deepEqual(parsed.passions, ["Fashion Design", "Styling"]);
});

test("parseVoiceProfileIntro handles empty input gracefully", () => {
  const parsed = parseVoiceProfileIntro("   ");
  assert.equal(parsed.displayName, undefined);
  assert.equal(parsed.city, undefined);
  assert.deepEqual(parsed.passions, []);
});

test("normalizeSpokenEmail converts spoken email dictation", () => {
  assert.equal(normalizeSpokenEmail("maya dot lin at gmail dot com"), "maya.lin@gmail.com");
  assert.equal(normalizeSpokenEmail("Jordan underscore lee at studio dot co"), "jordan_lee@studio.co");
});

test("normalizeSpokenHandle converts spoken handle or URL", () => {
  assert.equal(normalizeSpokenHandle("at maya lin"), "@mayalin");
  assert.equal(normalizeSpokenHandle("maya lin dot com"), "mayalin.com");
});
