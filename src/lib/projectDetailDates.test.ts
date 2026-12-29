import assert from "node:assert/strict";
import test from "node:test";
import { format } from "date-fns";
import { parseCalendarDate } from "./calendarDate.ts";

process.env.TZ = "America/New_York";

test("project detail date-only fields keep their saved day in New York", () => {
  assert.equal(new Date("2027-04-02T12:00:00Z").getTimezoneOffset(), 240);
  assert.equal(format(parseCalendarDate("2027-04-02"), "MMM d"), "Apr 2");
  assert.equal(format(parseCalendarDate("2027-01-01"), "MMM d"), "Jan 1");
  assert.equal(format(parseCalendarDate("2027-03-13"), "MMM d, yyyy"), "Mar 13, 2027");
  // The old parse is the bug: UTC midnight is the evening before in New York.
  assert.equal(format(new Date("2027-04-02"), "MMM d"), "Apr 1");
});

test("a stored midnight-UTC timestamp still shows the saved day", () => {
  assert.equal(format(parseCalendarDate("2027-04-02T00:00:00+00:00"), "MMM d"), "Apr 2");
});
