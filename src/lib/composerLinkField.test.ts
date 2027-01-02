import assert from "node:assert/strict";
import test from "node:test";
import { openComposerLinkField } from "./composerLinkField.ts";

test("the composer Link control focuses the link field and scrolls it into view", () => {
  const calls: string[] = [];
  const input = {
    focus() {
      calls.push("focus");
    },
    scrollIntoView(opts?: ScrollIntoViewOptions) {
      calls.push(`scroll:${opts?.block}:${opts?.behavior}`);
    },
  };
  assert.equal(openComposerLinkField(input), true);
  assert.deepEqual(calls, ["focus", "scroll:center:smooth"]);
  assert.equal(openComposerLinkField(null), false);
});
