import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MAX_MESSAGE_PHOTOS,
  messagePhotos,
  photoGrid,
  planAttachment,
  removePhoto,
  settleUploads,
  uploadFailureNotice,
  type Attachment,
} from "./messagePhotos.ts";
import { messageInsertRow, replySnippet } from "./messageReply.ts";

type F = { name: string; type: string };
const img = (n: number): F => ({ name: `p${n}.jpg`, type: "image/jpeg" });
const vid: F = { name: "clip.mov", type: "video/quicktime" };
const none: Attachment<F> = { kind: "none" };

describe("multi-photo messages", () => {
  it("adds picked photos up to the cap of 10", () => {
    const first = planAttachment(none, [img(1), img(2), img(3)]);
    assert.deepEqual(first, { next: { kind: "photos", files: [img(1), img(2), img(3)] }, notice: null });
    const more = planAttachment(first.next, Array.from({ length: 9 }, (_, i) => img(i + 4)));
    assert.equal(more.next.kind === "photos" && more.next.files.length, MAX_MESSAGE_PHOTOS);
    assert.equal(more.notice, "Up to 10 photos per message.");
  });

  it("sends a video on its own and keeps only photos from a mixed pick", () => {
    assert.deepEqual(planAttachment({ kind: "photos", files: [img(1)] }, [vid]).next, { kind: "single", file: vid, mediaType: "video" });
    const mixed = planAttachment(none, [img(1), vid]);
    assert.deepEqual(mixed.next, { kind: "photos", files: [img(1)] });
    assert.equal(mixed.notice, "Videos and voice files go in their own message.");
  });

  it("removes one photo from the strip, and the last one clears it", () => {
    const two: Attachment<F> = { kind: "photos", files: [img(1), img(2)] };
    assert.deepEqual(removePhoto(two, 0), { kind: "photos", files: [img(2)] });
    assert.deepEqual(removePhoto(removePhoto(two, 0), 0), { kind: "none" });
  });

  it("keeps uploaded photos in order and hands back the ones that failed", () => {
    const files = [img(1), img(2), img(3)];
    const out = settleUploads(files, [
      { status: "fulfilled", value: "u1" },
      { status: "rejected", reason: new Error("offline") },
      { status: "fulfilled", value: "u3" },
    ]);
    assert.deepEqual(out, { urls: ["u1", "u3"], failed: [img(2)] });
    assert.equal(uploadFailureNotice(1, 3), "1 of 3 photos did not upload. They are still in the composer to try again.");
    assert.equal(uploadFailureNotice(3, 3), "The photos did not upload. Try again.");
    assert.equal(uploadFailureNotice(0, 3), null);
  });

  it("reads every photo of a message, falling back to the single media_url", () => {
    assert.deepEqual(messagePhotos({ media_url: "a", media_type: "image", media_urls: ["a", "b"] }), ["a", "b"]);
    assert.deepEqual(messagePhotos({ media_url: "a", media_type: "image", media_urls: null }), ["a"]);
    assert.deepEqual(messagePhotos({ media_url: "v", media_type: "video" }), []);
  });

  it("lays out up to four tiles with a count for the rest", () => {
    const grid = photoGrid(["1", "2", "3", "4", "5", "6"]);
    assert.deepEqual(grid.tiles.map((t) => t.url), ["1", "2", "3", "4"]);
    assert.equal(grid.more, 2);
    assert.equal(photoGrid(["1"]).columns, 1);
    assert.equal(photoGrid(["1", "2", "3"]).more, 0);
  });

  it("writes media_urls only for two or more photos, with media_url as the first", () => {
    const row = messageInsertRow({ conversationId: "c", senderId: "u", mediaUrls: ["a", "b"], mediaType: "image" });
    assert.equal(row.media_url, "a");
    assert.deepEqual(row.media_urls, ["a", "b"]);
    const one = messageInsertRow({ conversationId: "c", senderId: "u", mediaUrls: ["a"], mediaType: "image" });
    assert.equal(one.media_url, "a");
    assert.equal("media_urls" in one, false);
    const plain = messageInsertRow({ conversationId: "c", senderId: "u", content: "hi" });
    assert.equal("media_urls" in plain, false);
  });

  it("names a multi-photo message in a reply quote", () => {
    assert.equal(replySnippet({ id: "m", sender_id: "u", content: null, media_type: "image", media_urls: ["a", "b", "c"] }), "3 photos");
  });
});
