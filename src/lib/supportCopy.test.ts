import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CARD_GIFT_DISCLOSURE } from "./supportCopy.ts";

describe("support copy", () => {
  it("tells viewers that a card gift is a tip to the host and that ETHER keeps 10%", () => {
    assert.match(CARD_GIFT_DISCLOSURE, /agree to tip the host/);
    assert.match(CARD_GIFT_DISCLOSURE, /ETHER keeps 10%/);
  });
});
