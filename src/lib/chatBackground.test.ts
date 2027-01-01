import { test } from "node:test";
import assert from "node:assert/strict";
import {
  backgroundEventText,
  chatBackgroundPath,
  fitWithin,
  mergeTimeline,
  presetCss,
  CHAT_BACKGROUND_PRESETS,
} from "./chatBackground.ts";

test("fitWithin keeps small photos and shrinks large ones proportionally", () => {
  assert.deepEqual(fitWithin(800, 600), { width: 800, height: 600 });
  assert.deepEqual(fitWithin(4000, 3000), { width: 1600, height: 1200 });
  assert.deepEqual(fitWithin(1500, 3000), { width: 800, height: 1600 });
});

test("storage path puts the uploader first and the chat third", () => {
  const p = chatBackgroundPath("user-1", "chat-1", "abc");
  assert.equal(p, "user-1/chat-backgrounds/chat-1/abc.jpg");
  assert.equal(p.split("/")[2], "chat-1");
});

test("every preset has a drawable background", () => {
  assert.equal(CHAT_BACKGROUND_PRESETS.length, 6);
  for (const p of CHAT_BACKGROUND_PRESETS) assert.ok(presetCss(p.id)?.includes("gradient"));
  assert.equal(presetCss("nope"), null);
});

test("system line wording", () => {
  assert.equal(backgroundEventText("set", "Ada", false), "Ada changed the chat background");
  assert.equal(backgroundEventText("set", "Ada", true), "You changed the chat background");
  assert.equal(backgroundEventText("removed", "Nico", false), "Nico removed the chat background");
  assert.equal(backgroundEventText("inherit", "Nico", false), "Nico switched back to the main chat background");
});

test("events merge into messages by time", () => {
  const merged = mergeTimeline(
    [
      { id: "m1", created_at: "2027-01-01T10:00:00Z" },
      { id: "m2", created_at: "2027-01-01T12:00:00Z" },
    ],
    [{ id: "e1", created_at: "2027-01-01T11:00:00Z" }],
  );
  assert.deepEqual(merged.map((i) => (i.kind === "message" ? i.message.id : i.event.id)), ["m1", "e1", "m2"]);
});
