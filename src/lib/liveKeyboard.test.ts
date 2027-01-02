import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { COMPOSER_FIELD_MAX_PX, COMPOSER_FIELD_MIN_PX, COMPOSER_GAP_PX, composerBottomPad, composerFieldHeight, keyboardPaddingStyle, liveKeyboardInset, pinMessageListToEnd, pinMessageListToLatest } from "./liveKeyboard.ts";

describe("live keyboard inset", () => {
  it("pads by the keyboard height and ignores a closed keyboard", () => {
    assert.equal(liveKeyboardInset(320), 320);
    assert.equal(liveKeyboardInset(320.6), 321);
    assert.equal(liveKeyboardInset(0), 0);
    assert.equal(liveKeyboardInset(-40), 0);
    assert.equal(liveKeyboardInset(Number.NaN), 0);
    assert.equal(liveKeyboardInset(undefined), 0);
    assert.equal(liveKeyboardInset(null), 0);
  });

  it("applies the keyboard height once and leaves closed-keyboard padding alone", () => {
    assert.equal(keyboardPaddingStyle(0), undefined);
    assert.equal(keyboardPaddingStyle(undefined), undefined);
    assert.deepEqual(keyboardPaddingStyle(336), { paddingBottom: 336 });
    assert.deepEqual(keyboardPaddingStyle(336.2), { paddingBottom: 336 });

    const once = keyboardPaddingStyle(320);
    const twice = keyboardPaddingStyle(once?.paddingBottom);
    assert.deepEqual(twice, { paddingBottom: 320 });
    assert.notEqual(twice?.paddingBottom, 640);
  });

  it("pins the message list to the newest row only while the keyboard is open", () => {
    const open = { scrollHeight: 800, scrollTop: 120 };
    assert.equal(pinMessageListToEnd(open, 300), true);
    assert.equal(open.scrollTop, 800);
    assert.equal(pinMessageListToEnd(open, 300), true);
    assert.equal(open.scrollTop, 800);

    const closed = { scrollHeight: 800, scrollTop: 120 };
    assert.equal(pinMessageListToEnd(closed, 0), false);
    assert.equal(closed.scrollTop, 120);
    assert.equal(pinMessageListToEnd(null, 300), false);
  });
});

describe("composer bottom padding", () => {
  it("drops the safe-area and the 16px minimum while the keyboard is open", () => {
    assert.equal(composerBottomPad(336), COMPOSER_GAP_PX);
    assert.equal(composerBottomPad(120), COMPOSER_GAP_PX);
    assert.ok(COMPOSER_GAP_PX < 16);
  });

  it("clears the home indicator only when the keyboard is closed", () => {
    assert.equal(composerBottomPad(0), `max(${COMPOSER_GAP_PX}px, env(safe-area-inset-bottom, 0px))`);
    assert.equal(composerBottomPad(undefined), `max(${COMPOSER_GAP_PX}px, env(safe-area-inset-bottom, 0px))`);
    assert.equal(composerBottomPad(-10), `max(${COMPOSER_GAP_PX}px, env(safe-area-inset-bottom, 0px))`);
  });
});


describe("composer field height", () => {
  it("stays one line for empty or short text and caps at five lines", () => {
    assert.equal(composerFieldHeight(0), COMPOSER_FIELD_MIN_PX);
    assert.equal(composerFieldHeight(20), COMPOSER_FIELD_MIN_PX);
    assert.equal(composerFieldHeight(36), COMPOSER_FIELD_MIN_PX);
    assert.equal(composerFieldHeight(60), 60);
    assert.equal(composerFieldHeight(132), COMPOSER_FIELD_MAX_PX);
    assert.equal(composerFieldHeight(200), COMPOSER_FIELD_MAX_PX);
    assert.equal(composerFieldHeight(Number.NaN), COMPOSER_FIELD_MIN_PX);
    assert.equal(COMPOSER_FIELD_MAX_PX, 132);
  });
});

describe("pin to latest", () => {
  it("pins even when the keyboard is closed, so a growing field keeps the last message in view", () => {
    const list = { scrollHeight: 800, scrollTop: 120 };
    assert.equal(pinMessageListToLatest(list), true);
    assert.equal(list.scrollTop, 800);
    assert.equal(pinMessageListToLatest(null), false);
  });
});
