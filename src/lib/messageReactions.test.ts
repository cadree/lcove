import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  REACTION_EMOJI,
  applyReactionToggle,
  isReactionEmoji,
  reactionChipLabel,
  reactionChips,
  reactionToggle,
  type ReactionRow,
} from "./messageReactions.ts";

const rows: ReactionRow[] = [
  { id: "r1", message_id: "m1", user_id: "me", emoji: "🔥" },
  { id: "r2", message_id: "m1", user_id: "kofi", emoji: "❤️" },
  { id: "r3", message_id: "m1", user_id: "jordan", emoji: "❤️" },
  { id: "r4", message_id: "m2", user_id: "blocked", emoji: "😂" },
  { id: "r5", message_id: "m2", user_id: "kofi", emoji: "nope" },
];

describe("message reactions", () => {
  it("matches the database's fixed set", () => {
    assert.deepEqual([...REACTION_EMOJI], ["❤️", "👍", "😂", "😮", "😢", "🔥"]);
    assert.equal(isReactionEmoji("❤️"), true);
    assert.equal(isReactionEmoji("❤"), false);
  });

  it("groups chips per message in picker order with counts and mine", () => {
    const chips = reactionChips(rows, "me");
    assert.deepEqual(chips.get("m1"), [
      { emoji: "❤️", count: 2, mine: false, myReactionId: null },
      { emoji: "🔥", count: 1, mine: true, myReactionId: "r1" },
    ]);
  });

  it("leaves out blocked members and unknown emoji", () => {
    const chips = reactionChips(rows, "me", ["blocked"]);
    assert.equal(chips.has("m2"), false);
  });

  it("toggles: removes my reaction, adds a new one", () => {
    assert.deepEqual(reactionToggle(rows, "m1", "🔥", "me"), { kind: "remove", reactionId: "r1" });
    assert.deepEqual(reactionToggle(rows, "m1", "❤️", "me"), { kind: "add", messageId: "m1", emoji: "❤️" });
  });

  it("applies a toggle locally before the server answers", () => {
    const added = applyReactionToggle(rows, { kind: "add", messageId: "m1", emoji: "❤️" }, "me", "temp");
    assert.equal(reactionChips(added, "me").get("m1")![0].count, 3);
    const removed = applyReactionToggle(rows, { kind: "remove", reactionId: "r1" }, "me", "temp");
    assert.equal(reactionChips(removed, "me").get("m1")!.length, 1);
  });

  it("labels chips for screen readers", () => {
    assert.equal(reactionChipLabel({ emoji: "❤️", count: 2, mine: false, myReactionId: null }), "Love, 2. Tap to add yours");
    assert.equal(reactionChipLabel({ emoji: "🔥", count: 1, mine: true, myReactionId: "r1" }), "Fire, 1, including you. Tap to remove yours");
  });
});
