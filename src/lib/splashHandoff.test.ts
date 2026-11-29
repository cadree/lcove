import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isWebViewInset, splashInsetShiftY } from "./splashHandoff.ts";

describe("splash handoff alignment", () => {
  it("does not shift a full-screen WebView (contentInset never, or the web)", () => {
    assert.equal(isWebViewInset({ innerHeight: 844, screenHeight: 844 }), false);
    assert.equal(
      splashInsetShiftY({ inset: false, safeAreaTop: 47, safeAreaBottom: 34 }),
      0,
    );
  });

  it("lifts the mark onto the window center when the WebView is safe-area inset", () => {
    // iPhone 14: 47 top + 34 bottom, viewport 763, window 844.
    assert.equal(isWebViewInset({ innerHeight: 763, screenHeight: 844 }), true);
    assert.equal(
      splashInsetShiftY({ inset: true, safeAreaTop: 47, safeAreaBottom: 34 }),
      (34 - 47) / 2,
    );
    // Dynamic Island: 59 top + 34 bottom.
    assert.equal(
      splashInsetShiftY({ inset: true, safeAreaTop: 59, safeAreaBottom: 34 }),
      (34 - 59) / 2,
    );
  });
});
