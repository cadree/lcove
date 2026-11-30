import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MAX_POST_MEDIA,
  appendDrafts,
  draftUploadFiles,
  focusFromPoint,
  hasStoredLayout,
  indexAtPoint,
  itemsFromUploads,
  leadColumns,
  mediaItemsColumn,
  mediaItemsColumnMissing,
  mediaRowColumns,
  moveItem,
  objectPosition,
  postMediaItems,
  type MediaDraft,
  type PostMediaItem,
} from "./postMedia.ts";

const photo = (n: number, extra: Partial<PostMediaItem> = {}): PostMediaItem => ({
  url: `https://cdn.test/p${n}.jpg`, type: "photo", thumbnail_url: null, focus_x: 50, focus_y: 50, fit: "cover", ...extra,
});
const video = (n: number): PostMediaItem => ({
  url: `https://cdn.test/v${n}.mp4`, type: "video", thumbnail_url: `https://cdn.test/v${n}.jpg`, focus_x: 50, focus_y: 50, fit: "cover",
});

describe("post media list", () => {
  it("renders an old single-photo post as one centered, filled photo", () => {
    const items = postMediaItems({ media_url: "https://cdn.test/old.jpg", media_type: "photo", media_items: null });
    assert.deepEqual(items, [{ url: "https://cdn.test/old.jpg", type: "photo", thumbnail_url: null, focus_x: 50, focus_y: 50, fit: "cover" }]);
    assert.equal(hasStoredLayout({ media_items: null }), false);
    assert.equal(objectPosition(items[0]), "50% 50%");
  });

  it("keeps an old video post's cover and treats a missing type as a photo", () => {
    assert.equal(postMediaItems({ media_url: "https://cdn.test/v.mp4", media_type: "video", thumbnail_url: "https://cdn.test/c.jpg" })[0].thumbnail_url, "https://cdn.test/c.jpg");
    assert.equal(postMediaItems({ media_url: "https://cdn.test/x.jpg", media_type: null })[0].type, "photo");
    assert.deepEqual(postMediaItems({ media_url: null, media_type: "text" }), []);
    assert.deepEqual(postMediaItems({ media_url: "https://cdn.test/x.jpg", media_type: "text" }), []);
  });

  it("reads a stored list in order and drops entries it cannot show", () => {
    const items = postMediaItems({
      media_url: "https://cdn.test/p1.jpg",
      media_type: "photo",
      media_items: [photo(1), { url: "javascript:alert(1)", type: "photo" }, video(2), "nope", photo(3, { fit: "contain", focus_x: 140, focus_y: -3 })],
    });
    assert.deepEqual(items.map((item) => item.url), ["https://cdn.test/p1.jpg", "https://cdn.test/v2.mp4", "https://cdn.test/p3.jpg"]);
    assert.equal(items[2].fit, "contain");
    assert.equal(items[2].focus_x, 100);
    assert.equal(items[2].focus_y, 0);
  });

  it("falls back to media_url when the stored list is empty or unreadable", () => {
    assert.equal(postMediaItems({ media_url: "https://cdn.test/a.jpg", media_type: "photo", media_items: [] }).length, 1);
    assert.equal(postMediaItems({ media_url: "https://cdn.test/a.jpg", media_type: "photo", media_items: "x" }).length, 1);
  });
});

describe("reorder", () => {
  it("moves an item earlier or later and ignores out-of-range moves", () => {
    const list = [photo(1), photo(2), photo(3)];
    assert.deepEqual(moveItem(list, 2, 0).map((i) => i.url.slice(-6)), ["p3.jpg", "p1.jpg", "p2.jpg"]);
    assert.deepEqual(moveItem(list, 0, 2).map((i) => i.url.slice(-6)), ["p2.jpg", "p3.jpg", "p1.jpg"]);
    assert.deepEqual(moveItem(list, 0, 7), list);
    assert.deepEqual(moveItem(list, -1, 1), list);
    assert.notEqual(moveItem(list, 1, 1), list);
  });

  it("finds the slot under a finger, or the nearest one in a wrapped grid", () => {
    // Two rows of three 60px thumbs with 8px gaps.
    const boxes = [0, 1, 2, 3, 4, 5].map((i) => ({ left: (i % 3) * 68, top: Math.floor(i / 3) * 68, width: 60, height: 60 }));
    assert.equal(indexAtPoint(boxes, 10, 10), 0);
    assert.equal(indexAtPoint(boxes, 150, 100), 5);
    assert.equal(indexAtPoint(boxes, 64, 30), 0);
    assert.equal(indexAtPoint(boxes, 400, 20), 2);
    assert.equal(indexAtPoint(boxes, -50, 200), 3);
    assert.equal(indexAtPoint([], 1, 1), -1);
  });

  it("re-mirrors the new first item into media_url, media_type and the cover", () => {
    const reordered = moveItem([photo(1), video(2)], 1, 0);
    assert.deepEqual(leadColumns(reordered), { media_url: "https://cdn.test/v2.mp4", media_type: "video", thumbnail_url: "https://cdn.test/v2.jpg" });
    assert.deepEqual(leadColumns(moveItem(reordered, 1, 0)), { media_url: "https://cdn.test/p1.jpg", media_type: "photo", thumbnail_url: null });
    assert.deepEqual(leadColumns([]), { media_url: null, media_type: "text", thumbnail_url: null });
  });
});

describe("focus and fit", () => {
  it("turns a touch on the whole photo into a focus point", () => {
    const box = { left: 20, top: 100, width: 200, height: 300 };
    assert.deepEqual(focusFromPoint(box, 20, 100), { focus_x: 0, focus_y: 0 });
    assert.deepEqual(focusFromPoint(box, 170, 175), { focus_x: 75, focus_y: 25 });
    assert.deepEqual(focusFromPoint(box, 999, -40), { focus_x: 100, focus_y: 0 });
    assert.deepEqual(focusFromPoint({ left: 0, top: 0, width: 0, height: 0 }, 5, 5), { focus_x: 50, focus_y: 50 });
  });

  it("stores a single centered photo as a plain legacy row", () => {
    assert.equal(mediaItemsColumn([photo(1)]), null);
    assert.deepEqual(mediaRowColumns([photo(1)]), { media_url: "https://cdn.test/p1.jpg", media_type: "photo" });
  });

  it("stores a single photo once its focus moves or it is set to fit", () => {
    assert.equal(mediaItemsColumn([photo(1, { focus_y: 20 })])?.length, 1);
    const fit = mediaRowColumns([photo(1, { fit: "contain" })]);
    assert.equal(fit.media_items?.[0].fit, "contain");
    assert.equal(fit.media_url, fit.media_items?.[0].url);
  });

  it("stores several items with the first mirrored, at most 10", () => {
    const many = Array.from({ length: 12 }, (_, i) => photo(i + 1));
    const row = mediaRowColumns([video(0), ...many]);
    assert.equal(row.media_items?.length, MAX_POST_MEDIA);
    assert.equal(row.media_type, "video");
    assert.equal(row.thumbnail_url, "https://cdn.test/v0.jpg");
    assert.equal(row.media_items?.[0].url, row.media_url);
    assert.equal(row.media_items?.[1].thumbnail_url, null);
  });
});

describe("upload", () => {
  type F = { name: string };
  const draft = (name: string, type: "photo" | "video", cover?: string): MediaDraft<F> => ({
    file: { name }, type, cover: cover ? { name: cover } : null, focus_x: 30, focus_y: 70, fit: type === "photo" ? "contain" : "cover",
  });

  it("uploads each item followed by its video cover and pairs the URLs back in order", () => {
    const drafts = [draft("a.jpg", "photo"), draft("b.mov", "video", "b-cover.jpg"), draft("c.jpg", "photo")];
    assert.deepEqual(draftUploadFiles(drafts).map((f) => f.name), ["a.jpg", "b.mov", "b-cover.jpg", "c.jpg"]);
    const items = itemsFromUploads(drafts, ["https://s/a", "https://s/b", "https://s/bc", "https://s/c"]);
    assert.deepEqual(items.map((i) => [i.url, i.type, i.thumbnail_url, i.fit]), [
      ["https://s/a", "photo", null, "contain"],
      ["https://s/b", "video", "https://s/bc", "cover"],
      ["https://s/c", "photo", null, "contain"],
    ]);
    assert.equal(items[0].focus_x, 30);
    assert.equal(items[0].focus_y, 70);
  });

  it("caps a pick at 10 and reports how many were left out", () => {
    const seven = Array.from({ length: 7 }, (_, i) => i);
    assert.deepEqual(appendDrafts(seven, [7, 8, 9, 10, 11]), { next: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], dropped: 2 });
    assert.deepEqual(appendDrafts([], [1, 2]), { next: [1, 2], dropped: 0 });
  });

  it("recognizes a database that does not have the column yet", () => {
    assert.equal(mediaItemsColumnMissing({ message: "Could not find the 'media_items' column of 'posts' in the schema cache" }), true);
    assert.equal(mediaItemsColumnMissing({ message: "new row violates row-level security policy" }), false);
    assert.equal(mediaItemsColumnMissing(null), false);
  });
});

describe("frame styles", () => {
  it("fills by default and shows the whole picture when set to fit", async () => {
    const { mediaFitClass, mediaFitStyle } = await import("./postMedia.ts");
    assert.equal(mediaFitClass({ fit: "cover" }), "object-cover");
    assert.equal(mediaFitClass({ fit: "contain" }), "object-contain");
    assert.deepEqual(mediaFitStyle({ fit: "cover", focus_x: 25, focus_y: 80 }), { objectPosition: "25% 80%" });
    assert.deepEqual(mediaFitStyle({ fit: "contain", focus_x: 25, focus_y: 80 }), { objectPosition: "50% 50%" });
  });
});
