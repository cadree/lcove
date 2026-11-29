import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  FADE_IN_MS,
  INTRO_MS,
  NATIVE_INTRO_MS,
  PULSE_LOGO_FLOOR,
  PULSE_MS,
  REDUCED_FADE_IN_MS,
  splashFrame,
  splashIntroMs,
} from "./etherSplash.ts";

describe("splashFrame", () => {
  it("fades in, then pulses once without going dark, then holds", () => {
    const first = splashFrame(0, { reduced: false, nativeHandoff: false });
    assert.equal(first.logo, 0);
    assert.equal(first.brightness, 1);

    const midFade = splashFrame(FADE_IN_MS / 2, { reduced: false, nativeHandoff: false });
    assert.ok(midFade.logo > 0.2 && midFade.logo < 0.9);

    const startPulse = splashFrame(FADE_IN_MS, { reduced: false, nativeHandoff: false });
    assert.ok(startPulse.logo > 0.95);

    const trough = splashFrame(FADE_IN_MS + PULSE_MS / 2, { reduced: false, nativeHandoff: false });
    assert.ok(trough.logo >= PULSE_LOGO_FLOOR - 0.02);
    assert.ok(trough.logo < 0.95);
    assert.ok(trough.brightness > 1 && trough.brightness <= 1.1);

    const end = splashFrame(INTRO_MS, { reduced: false, nativeHandoff: false });
    assert.equal(end.logo, 1);
    assert.equal(end.brightness, 1);
    assert.equal(splashFrame(INTRO_MS + 400, { reduced: false, nativeHandoff: false }).logo, 1);
  });

  it("skips the fade-in when handing off from the native splash, so the mark does not blink off", () => {
    assert.equal(splashIntroMs({ reduced: false, nativeHandoff: true }), NATIVE_INTRO_MS);
    const first = splashFrame(0, { reduced: false, nativeHandoff: true });
    assert.equal(first.logo, 1);
    const trough = splashFrame(PULSE_MS / 2, { reduced: false, nativeHandoff: true });
    assert.ok(trough.logo >= PULSE_LOGO_FLOOR - 0.02);
    assert.ok(trough.logo < 0.95);
  });

  it("fades without a pulse when motion is reduced", () => {
    assert.equal(splashFrame(0, { reduced: true, nativeHandoff: false }).logo, 0);
    assert.equal(splashFrame(REDUCED_FADE_IN_MS, { reduced: true, nativeHandoff: false }).logo, 1);
    assert.equal(splashFrame(REDUCED_FADE_IN_MS / 2, { reduced: true, nativeHandoff: false }).brightness, 1);
    assert.equal(splashFrame(0, { reduced: true, nativeHandoff: true }).logo, 1);
    assert.equal(splashFrame(100, { reduced: true, nativeHandoff: true }).logo, 1);
    assert.equal(splashIntroMs({ reduced: true, nativeHandoff: true }), 0);
  });
});
