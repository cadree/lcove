import assert from "node:assert/strict";
import test from "node:test";
import {
  TAB_BAR_CLEARANCE_PAD_PX,
  clearanceScrollDelta,
  reservedBottomPx,
  scrollClearOfFixedBottom,
} from "./fixedBottomClearance.ts";

test("clearance is zero when the action row already sits above the tab bar", () => {
  assert.equal(clearanceScrollDelta(680, 740, 844, 85), 0);
});

test("clearance is the overlap plus padding when the action row sits under the tab bar", () => {
  // 390x844 idle: actions 745–806, nav height 85, nav top 759.
  const delta = clearanceScrollDelta(745, 806, 844, 85);
  assert.equal(delta, 806 - (844 - 85 - TAB_BAR_CLEARANCE_PAD_PX));
  assert.equal(delta, 55);
});

test("clearance is zero when the action row is fully below the fold", () => {
  // 320x568 idle: actions start at 802, below the 568 viewport.
  assert.equal(clearanceScrollDelta(802, 863, 568, 85), 0);
});

test("reserved bottom follows the measured tab bar height", () => {
  assert.equal(reservedBottomPx(null), 0);
  assert.equal(reservedBottomPx({ getBoundingClientRect: () => ({ height: 85 }) }), 85);
});

test("scrollClearOfFixedBottom jumps just enough and does nothing when already clear or missing", () => {
  const scrolls: number[] = [];
  const rect = (top: number, bottom: number) =>
    ({ top, bottom, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) });
  const el = { getBoundingClientRect: () => rect(745, 806) } as unknown as HTMLElement;
  const nav = { getBoundingClientRect: () => ({ height: 85 }) };
  assert.equal(
    scrollClearOfFixedBottom(el, {
      nav,
      viewportHeight: 844,
      currentScrollY: 0,
      scrollToY: (y) => scrolls.push(y),
    }),
    55,
  );
  assert.deepEqual(scrolls, [55]);

  const clearEl = { getBoundingClientRect: () => rect(680, 740) } as unknown as HTMLElement;
  assert.equal(
    scrollClearOfFixedBottom(clearEl, {
      nav,
      viewportHeight: 844,
      currentScrollY: 0,
      scrollToY: (y) => scrolls.push(y),
    }),
    0,
  );
  assert.deepEqual(scrolls, [55]);
  assert.equal(scrollClearOfFixedBottom(null), 0);
});
