import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  BREATH_BRIGHTNESS_PEAK,
  BREATH_LOGO_FLOOR,
  BREATH_MS,
  FADE_IN_MS,
  INTRO_MS,
  LIFT_BLUR_PX,
  LIFT_SCALE_END,
  NATIVE_INTRO_MS,
  REDUCED_FADE_IN_MS,
  splashFrame,
  splashIntroMs,
  splashLiftFrame,
} from "./etherSplash.ts";

describe("splashFrame", () => {
  it("fades in, then breathes the glow once without dimming the mark, then holds", () => {
    const first = splashFrame(0, { reduced: false, nativeHandoff: false });
    assert.equal(first.logo, 0);
    assert.equal(first.brightness, 1);
    assert.equal(first.glow, 0);

    const midFade = splashFrame(FADE_IN_MS / 2, { reduced: false, nativeHandoff: false });
    assert.ok(midFade.logo > 0.2 && midFade.logo < 0.9);
    assert.equal(midFade.brightness, 1);

    const startBreath = splashFrame(FADE_IN_MS, { reduced: false, nativeHandoff: false });
    assert.equal(startBreath.logo, 1);
    assert.equal(startBreath.brightness, 1);

    const peak = splashFrame(FADE_IN_MS + BREATH_MS / 2, { reduced: false, nativeHandoff: false });
    assert.equal(peak.logo, BREATH_LOGO_FLOOR);
    assert.ok(peak.logo >= 0.94);
    assert.ok(peak.brightness > 1 && peak.brightness <= BREATH_BRIGHTNESS_PEAK + 0.001);
    assert.ok(peak.glow > 0.4);

    const end = splashFrame(INTRO_MS, { reduced: false, nativeHandoff: false });
    assert.equal(end.logo, 1);
    assert.equal(end.brightness, 1);
    assert.equal(end.glow, 0);
    assert.equal(splashFrame(INTRO_MS + 400, { reduced: false, nativeHandoff: false }).logo, 1);
    assert.equal(INTRO_MS, 720);
  });

  it("skips the fade-in when handing off from the native splash, so the mark does not blink off", () => {
    assert.equal(splashIntroMs({ reduced: false, nativeHandoff: true }), NATIVE_INTRO_MS);
    assert.equal(NATIVE_INTRO_MS, 480);
    const first = splashFrame(0, { reduced: false, nativeHandoff: true });
    assert.equal(first.logo, 1);
    const peak = splashFrame(BREATH_MS / 2, { reduced: false, nativeHandoff: true });
    assert.equal(peak.logo, 1);
    assert.ok(peak.brightness > 1 && peak.brightness <= BREATH_BRIGHTNESS_PEAK + 0.001);
    assert.ok(peak.glow > 0.4);
  });

  it("fades without a glow breath when motion is reduced", () => {
    assert.equal(splashFrame(0, { reduced: true, nativeHandoff: false }).logo, 0);
    assert.equal(splashFrame(REDUCED_FADE_IN_MS, { reduced: true, nativeHandoff: false }).logo, 1);
    assert.equal(splashFrame(REDUCED_FADE_IN_MS / 2, { reduced: true, nativeHandoff: false }).brightness, 1);
    assert.equal(splashFrame(REDUCED_FADE_IN_MS / 2, { reduced: true, nativeHandoff: false }).glow, 0);
    assert.equal(splashFrame(0, { reduced: true, nativeHandoff: true }).logo, 1);
    assert.equal(splashFrame(100, { reduced: true, nativeHandoff: true }).logo, 1);
    assert.equal(splashIntroMs({ reduced: true, nativeHandoff: true }), 0);
  });
});

describe("splashLiftFrame", () => {
  it("dissolves by scaling about 5% and blurring as the veil eases out, with no jump at the start", () => {
    const liftMs = 600;
    const start = splashLiftFrame(0, liftMs);
    assert.equal(start.veil, 1);
    assert.equal(start.scale, 1);
    assert.equal(start.blur, 0);

    const mid = splashLiftFrame(liftMs / 2, liftMs);
    assert.ok(mid.veil > 0 && mid.veil < 1);
    assert.ok(mid.scale > 1 && mid.scale < LIFT_SCALE_END);
    assert.ok(mid.blur > 0 && mid.blur < LIFT_BLUR_PX);

    const end = splashLiftFrame(liftMs, liftMs);
    assert.equal(end.veil, 0);
    assert.equal(end.scale, LIFT_SCALE_END);
    assert.ok(end.scale >= 1.04 && end.scale <= 1.06);
    assert.equal(end.blur, LIFT_BLUR_PX);
  });
});
