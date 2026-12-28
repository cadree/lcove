import assert from "node:assert/strict";
import test from "node:test";
import { displayNameError, prefillName } from "./displayName.ts";

test("a display name with a bracket says which character was rejected", () => {
  assert.equal(
    displayNameError("Ada [Lovelace]"),
    "“[”, “]” is not allowed in a name. Use letters, spaces, hyphens, or apostrophes.",
  );
  assert.equal(displayNameError("Ada Lovelace"), null);
  assert.equal(displayNameError("O'Neil-Smith"), null);
});

test("display names accept the typographic apostrophe and keep moderation", () => {
  assert.equal(displayNameError("O\u2019Neil"), null);
  assert.equal(displayNameError("Zo\u00eb D\u2019Angelo"), null);
  assert.ok(displayNameError("O\u2019Neil2"));
  assert.ok(displayNameError("O\u201CNeil"));
  assert.equal(displayNameError("p\u00f6rn O\u2019Neil"), "That text isn't allowed.");
});

test("an email in the name field asks for a name and is never pre-filled", () => {
  assert.equal(displayNameError("jobs4someone@gmail.com"), "Use your name here, not your email.");
  assert.equal(prefillName(" someone@gmail.com "), "");
  assert.equal(prefillName(" Ada Lovelace "), "Ada Lovelace");
  assert.equal(prefillName(undefined), "");
});

test("a normal name or alias passes, and email-shaped values are rejected", () => {
  assert.equal(displayNameError("Ada"), null);
  assert.equal(displayNameError("AJ"), null);
  assert.equal(displayNameError("L-Cove"), null);
  assert.equal(displayNameError("someone@ether.app"), "Use your name here, not your email.");
  assert.equal(displayNameError("Name@Company"), "Use your name here, not your email.");
});

// cspell:disable -- Unicode names are intentional test data.
test("display names accept accented and other Unicode letters", () => {
  for (const name of ["José Núñez", "Zoë", "François D'Angelo", "李小龍", "Мария", "محمد", "हिन्दी", "Jose\u0301"]) {
    assert.equal(displayNameError(name), null, name);
  }
});

test("Unicode display names keep the existing restrictions", () => {
  assert.equal(displayNameError("josé@example.com"), "Use your name here, not your email.");
  for (const name of ["José2", "José_", "José😀", "José＠example", "Jo\u200bse", "Jo\u202ese", "\u0301José", "Jose \u0301", "\u3164\u3164"]) {
    assert.ok(displayNameError(name), JSON.stringify(name));
  }
  assert.equal(displayNameError("É"), "Name must be at least 2 characters.");
  assert.equal(displayNameError("é".repeat(51)), "Name must be 50 characters or less.");
  assert.equal(displayNameError("pörn"), "That text isn't allowed.");
  assert.equal(displayNameError("po\u0308rn"), "That text isn't allowed.");
});
// cspell:enable
