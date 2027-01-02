import test from "node:test";
import assert from "node:assert/strict";
import { computePledgeBreakdown, formatCountdown, escrowStatusLabel, pledgeStatusLabel } from "./travelEscrowFormat.ts";

test("computePledgeBreakdown calculates base and 10-15% organizer margin in cents", () => {
  assert.deepEqual(computePledgeBreakdown(10000, 0), { base: 10000, margin: 0, total: 10000 });
  assert.deepEqual(computePledgeBreakdown(10000, 1200), { base: 10000, margin: 1200, total: 11200 });
  assert.deepEqual(computePledgeBreakdown(3333, 1500), { base: 3333, margin: 500, total: 3833 });
});

test("formatCountdown handles days, hours, minutes and expiration", () => {
  const base = Date.UTC(2027, 0, 1, 12, 0, 0);
  assert.equal(formatCountdown(new Date(base + 50 * 3600_000).toISOString(), base), "2d 2h");
  assert.equal(formatCountdown(new Date(base + 23 * 3600_000 + 15 * 60_000).toISOString(), base), "23h 15m");
  assert.equal(formatCountdown(new Date(base - 1000).toISOString(), base), "Expired");
});

test("status labels are human readable", () => {
  assert.equal(escrowStatusLabel("booking_window"), "48h booking & receipt window");
  assert.equal(pledgeStatusLabel("payment_failed"), "Payment failed · 48h grace");
});
