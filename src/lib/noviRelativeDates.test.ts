import assert from "node:assert/strict";
import test from "node:test";
import {
  parseProjectDrop,
  reconcileDraftRoles,
  relativeDatesInNotes,
  resolveDropClock,
  sanitizeAiProjectDraft,
} from "./noviProjectDrop.ts";

// Monday, December 28, 2026, 9 PM in New York (already December 29 in UTC).
const evening = new Date("2026-12-29T02:00:00Z");
const clock = resolveDropClock({ today: "2026-12-28", timeZone: "America/New_York" }, evening);

test("the clock uses the client's local day, then its timezone, then New York", () => {
  assert.deepEqual(clock, { today: "2026-12-28", timeZone: "America/New_York", weekday: "Monday" });
  assert.equal(resolveDropClock({}, evening).today, "2026-12-28");
  assert.equal(resolveDropClock({ timeZone: "Pacific/Auckland" }, evening).today, "2026-12-29");
  assert.equal(resolveDropClock({ today: "2026-02-30", timeZone: "Not/AZone" }, evening).timeZone, "America/New_York");
  assert.equal(resolveDropClock({ today: "2026-02-30" }, evening).today, "2026-12-28");
});

test("relative phrases resolve from the local day", () => {
  const dates = (text: string) => relativeDatesInNotes(text, clock.today).map((d) => d.date);
  assert.deepEqual(dates("shooting next saturday at finlay park"), ["2027-01-02"]);
  assert.deepEqual(dates("this friday and again in two weeks"), ["2027-01-01", "2027-01-11"]);
  assert.deepEqual(dates("tomorrow"), ["2026-12-29"]);
  assert.deepEqual(dates("in 3 days"), ["2026-12-31"]);
  assert.deepEqual(dates("next week"), ["2027-01-04"]);
  assert.deepEqual(relativeDatesInNotes("next monday", "2026-12-28").map((d) => d.date), ["2027-01-04"]);
  assert.deepEqual(relativeDatesInNotes("next monday", "2026-12-28").map((d) => d.date), ["2027-01-04"]);
  assert.deepEqual(relativeDatesInNotes("next saturday", "2027-01-02").map((d) => d.date), ["2027-01-09"]);
  assert.deepEqual(relativeDatesInNotes("this saturday", "2027-01-02").map((d) => d.date), ["2027-01-02"]);
});

test("the offline draft fills relative shoot dates", () => {
  const a = parseProjectDrop("shooting next saturday at finlay park, need a photographer + mua + 2 models, no pay just credits", evening, clock);
  assert.equal(a.start_date, "2027-01-02");
  const b = parseProjectDrop("this friday and again in two weeks", evening, clock);
  assert.equal(b.start_date, "2027-01-01");
  assert.equal(b.end_date, "2027-01-11");
});

test("an AI draft with a wrong or blank relative date is corrected from the notes", () => {
  const notes = { rawText: "shooting next saturday at finlay park, need a photographer + mua + 2 models, no pay just credits" };
  const wrong = sanitizeAiProjectDraft({ title: "Finlay Park", start_date: "2027-01-09", roles: [] }, notes, clock);
  assert.equal(wrong?.start_date, "2027-01-02");
  const blank = sanitizeAiProjectDraft({ title: "Finlay Park", start_date: "", roles: [] }, notes, clock);
  assert.equal(blank?.start_date, "2027-01-02");
  const two = sanitizeAiProjectDraft({ title: "Shoot days", start_date: "2027-01-01", end_date: "", roles: [] }, { rawText: "this friday and again in two weeks" }, clock);
  assert.equal(two?.start_date, "2027-01-01");
  assert.equal(two?.end_date, "2027-01-11");
});

test("an explicit date in the notes is left to the model", () => {
  const d = sanitizeAiProjectDraft({ title: "Short", start_date: "2027-02-14", roles: [] }, { rawText: "shoot feb 14, maybe next saturday instead" }, clock);
  assert.equal(d?.start_date, "2027-02-14");
});

test("every listed role is kept, including a second role the AI dropped", () => {
  const notes = { rawText: "need a sound person and a gaffer, paying like $300 each, shoot feb 14" };
  const offline = parseProjectDrop(notes, evening, clock);
  assert.deepEqual(offline.roles.map((r) => r.role_name).sort(), ["Lighting technician", "Sound person"]);
  const ai = sanitizeAiProjectDraft({
    title: "Short",
    project_type: "paid",
    roles: [{ role_name: "Gaffer", payout_amount: 300, credit_amount: 0, slots_available: 1 }],
  }, notes, clock);
  assert.deepEqual(ai?.roles.map((r) => r.role_name).sort(), ["Gaffer", "Sound person"]);

  const crew = sanitizeAiProjectDraft({
    title: "Portraits",
    roles: [{ role_name: "Photographer", payout_amount: 0, credit_amount: 0, slots_available: 1 }],
  }, { rawText: "shooting next saturday at finlay park, need a photographer + mua + 2 models, no pay just credits" }, clock);
  assert.deepEqual(crew?.roles.map((r) => [r.role_name, r.slots_available]), [["Photographer", 1], ["Makeup artist", 1], ["Model", 2]]);

  const merged = reconcileDraftRoles(
    { ...offline, roles: [{ role_name: "Makeup Artist", description: "", payout_amount: 0, credit_amount: 0, slots_available: 1 }] },
    parseProjectDrop("need a mua and a photographer", evening, clock),
  );
  assert.deepEqual(merged.roles.map((r) => r.role_name), ["Makeup Artist", "Photographer"]);
});
