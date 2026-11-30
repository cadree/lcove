import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  NATIVE_MARK_INK_WIDTH,
  NATIVE_SPLASH_CANVAS,
  WEB_MARK_ASSET_WIDTH,
  WEB_MARK_INK_WIDTH,
  isWebViewInset,
  splashInsetShiftY,
  splashMarkWidthPx,
  splashShiftYFromOverlay,
} from "./splashHandoff.ts";

describe("splash handoff alignment", () => {
  it("does not shift a full-screen WebView (contentInset never, or the web)", () => {
    assert.equal(isWebViewInset({ innerHeight: 844, screenHeight: 844 }), false);
    assert.equal(
      splashInsetShiftY({ inset: false, safeAreaTop: 47, safeAreaBottom: 34 }),
      0,
    );
  });

  it("lifts the mark onto the window center when the overlay itself is the safe-area box", () => {
    // iPhone 14: 47 top + 34 bottom, viewport 763, window 844.
    assert.equal(isWebViewInset({ innerHeight: 763, screenHeight: 844 }), true);
    assert.equal(
      splashInsetShiftY({ inset: true, safeAreaTop: 47, safeAreaBottom: 34 }),
      (34 - 47) / 2,
    );
    assert.equal(
      splashShiftYFromOverlay({
        screenHeight: 844,
        overlayHeight: 763,
        overlayTop: 0,
        safeAreaTop: 47,
        safeAreaBottom: 34,
      }),
      (34 - 47) / 2,
    );
    // Dynamic Island: 59 top + 34 bottom.
    assert.equal(
      splashInsetShiftY({ inset: true, safeAreaTop: 59, safeAreaBottom: 34 }),
      (34 - 59) / 2,
    );
  });

  it("does not shift when the fixed overlay already matches the screen, even if innerHeight is inset", () => {
    // Cadre's 420×912 iPhone (1.0.6-web.15): innerHeight can be short because
    // contentInset is "always", but position:fixed already covers the window.
    // A safe-area translateY would sit the web mark ~18pt above the native one.
    assert.equal(isWebViewInset({ innerHeight: 816, screenHeight: 912 }), true);
    assert.equal(
      splashShiftYFromOverlay({
        screenHeight: 912,
        overlayHeight: 912,
        overlayTop: 0,
        safeAreaTop: 62,
        safeAreaBottom: 34,
      }),
      0,
    );
    assert.equal(
      splashShiftYFromOverlay({
        screenHeight: 912,
        overlayHeight: 912,
        overlayTop: 0,
        safeAreaTop: 59,
        safeAreaBottom: 34,
      }),
      0,
    );
  });
});

describe("splash mark width from the LaunchScreen storyboard", () => {
  it("uses aspect-fill of the 2732 canvas on the full window and the measured 804px web ink", () => {
    assert.equal(NATIVE_SPLASH_CANVAS, 2732);
    assert.equal(NATIVE_MARK_INK_WIDTH, 1046);
    assert.equal(WEB_MARK_ASSET_WIDTH, 840);
    assert.equal(WEB_MARK_INK_WIDTH, 804);
    const width = splashMarkWidthPx(420, 912);
    const scale = 912 / 2732;
    const expected = scale * 1046 * (840 / 804);
    assert.equal(width, expected);
    // Ink on screen equals the native aspect-fill ink (1046 * scale).
    const ink = width * (804 / 840);
    assert.ok(Math.abs(ink - 1046 * scale) < 1e-9);
  });

  it("uses the longer window side, matching scaleAspectFill, and is zero for bad bounds", () => {
    assert.equal(splashMarkWidthPx(912, 420), splashMarkWidthPx(420, 912));
    assert.equal(splashMarkWidthPx(0, 912), 0);
    assert.equal(splashMarkWidthPx(420, 0), 0);
  });
});
