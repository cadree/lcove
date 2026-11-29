import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  SPLASH_HOLD_MS,
  SPLASH_LIFT_MS,
  SPLASH_MAX_WAIT_MS,
  SPLASH_REDUCED_HOLD_MS,
  SPLASH_REDUCED_LIFT_MS,
  landingHeld,
  markFirstScreenReady,
  onFirstScreenReady,
  splashLiftDelay,
  splashLiftMs,
} from "./bootReady.ts";

describe("splashLiftDelay", () => {
  it("keeps waiting while the first screen is not ready", () => {
    assert.equal(splashLiftDelay({ elapsedMs: 0, ready: false, reduced: false }), null);
    assert.equal(splashLiftDelay({ elapsedMs: SPLASH_HOLD_MS + 500, ready: false, reduced: false }), null);
  });
  it("lets the intro finish even when the screen is ready early", () => {
    assert.equal(splashLiftDelay({ elapsedMs: 100, ready: true, introMs: 1000 }), 900);
    assert.equal(splashLiftDelay({ elapsedMs: 10, ready: true, reduced: true }), SPLASH_REDUCED_HOLD_MS - 10);
  });
  it("lifts at once when the screen is ready after the intro", () => {
    assert.equal(splashLiftDelay({ elapsedMs: 1500, ready: true, introMs: 1000 }), 0);
  });
  it("does not add a wait when the intro is already over or was skipped", () => {
    assert.equal(splashLiftDelay({ elapsedMs: 40, ready: true, introMs: 0 }), 0);
  });
  it("gives up at the cap so a stuck app cannot hold the splash", () => {
    assert.equal(splashLiftDelay({ elapsedMs: SPLASH_MAX_WAIT_MS, ready: false, reduced: false }), 0);
  });
  it("uses a shorter opacity-only lift when motion is reduced", () => {
    assert.equal(splashLiftMs({ reduced: false }), SPLASH_LIFT_MS);
    assert.equal(splashLiftMs({ reduced: true }), SPLASH_REDUCED_LIFT_MS);
    assert.equal(SPLASH_LIFT_MS, 600);
    assert.ok(SPLASH_REDUCED_LIFT_MS < SPLASH_LIFT_MS);
  });
});

describe("landingHeld", () => {
  const base = { isLandingRoute: true, signedIn: false, authLoading: false, native: false, storedSession: false };
  it("never holds another route", () => {
    assert.equal(landingHeld({ ...base, isLandingRoute: false, signedIn: true }), false);
  });
  it("holds for a signed-in member, who is sent to the feed", () => {
    assert.equal(landingHeld({ ...base, signedIn: true }), true);
  });
  it("holds a native launch until the session read finishes", () => {
    assert.equal(landingHeld({ ...base, native: true, authLoading: true }), true);
    assert.equal(landingHeld({ ...base, native: true, authLoading: false }), false);
  });
  it("holds a web launch only when a session token is stored", () => {
    assert.equal(landingHeld({ ...base, authLoading: true, storedSession: true }), true);
    assert.equal(landingHeld({ ...base, authLoading: true, storedSession: false }), false);
  });
});

describe("first screen signal", () => {
  it("calls waiters once, then answers late callers at once", () => {
    let calls = 0;
    const cancelled = onFirstScreenReady(() => { calls += 100; });
    cancelled();
    onFirstScreenReady(() => { calls += 1; });
    markFirstScreenReady();
    markFirstScreenReady();
    assert.equal(calls, 1);
    onFirstScreenReady(() => { calls += 1; });
    assert.equal(calls, 2);
  });
});
