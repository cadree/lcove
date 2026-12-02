import assert from "node:assert/strict";
import test from "node:test";
import { deleteTrackPrompt, sheetTrack } from "./trackSheet.ts";

test("the sheet shows the latest copy of the opened song", () => {
  const opened = { id: "a", is_published: true };
  assert.equal(sheetTrack(null, [opened]), null);
  assert.deepEqual(sheetTrack(opened, [{ id: "a", is_published: false }]), { id: "a", is_published: false });
  assert.equal(sheetTrack(opened, []), opened, "falls back to the opened row while the list reloads");
});

test("delete asks with the song name and says it cannot be undone", () => {
  assert.match(deleteTrackPrompt("Late Bloom"), /^Delete "Late Bloom"\?/);
  assert.match(deleteTrackPrompt("Late Bloom"), /cannot be undone/);
  assert.match(deleteTrackPrompt("  "), /^Delete "this song"\?/);
});
