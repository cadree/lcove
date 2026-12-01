import { test } from "node:test";
import assert from "node:assert/strict";
import { isSwipeDownClose, storyPeopleOrder, storyPersonStep } from "./storyQueue.ts";

test("own story first, then the people the row shows, no duplicates", () => {
  assert.deepEqual(storyPeopleOrder("me", true, ["a", "me", "b"]), ["me", "a", "b"]);
  assert.deepEqual(storyPeopleOrder("me", false, ["a", "b"]), ["a", "b"]);
});

test("next and previous walk every person in order and stop at the ends", () => {
  const order = ["me", "a", "b", "c"];
  assert.equal(storyPersonStep(order, "a", 1), "b");
  assert.equal(storyPersonStep(order, "b", 1), "c");
  assert.equal(storyPersonStep(order, "c", 1), null);
  assert.equal(storyPersonStep(order, "b", -1), "a");
  assert.equal(storyPersonStep(order, "me", -1), null);
});

test("a hidden person is never stepped into", () => {
  // the row hides "x" (for example a Location filter), so it is not in the order
  const order = storyPeopleOrder(null, false, ["a", "b"]);
  assert.equal(storyPersonStep(order, "a", 1), "b");
});

test("swipe down closes on a long or fast downward drag only", () => {
  assert.equal(isSwipeDownClose(0, 140, 400), true);
  assert.equal(isSwipeDownClose(5, 60, 60), true);
  assert.equal(isSwipeDownClose(0, 60, 400), false);
  assert.equal(isSwipeDownClose(120, 130, 200), false);
  assert.equal(isSwipeDownClose(0, -200, 200), false);
});
