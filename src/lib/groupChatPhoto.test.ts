import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { groupPhotoPath, newGroupPhotoPath } from "./groupChatPhoto.ts";

const chat = "8a214108-e244-4e5f-a49a-d36f0d19a1da";
const file = "11111111-1111-4111-8111-111111111111";
const base = "https://example.supabase.co/storage/v1/object/public/media/";

describe("group chat photo paths", () => {
  it("finds only photos stored in this group's folder", () => {
    const path = newGroupPhotoPath(chat, file);
    assert.equal(groupPhotoPath(base + path, chat), path);
    assert.equal(groupPhotoPath(base + path, file), null);
    assert.equal(groupPhotoPath(base + file + "/project-covers/a.jpg", chat), null);
    assert.equal(groupPhotoPath(base + "group-photos/" + chat + "/other.jpg", chat), null);
    assert.equal(groupPhotoPath(null, chat), null);
  });
});
