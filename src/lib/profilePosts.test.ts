import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isTextOnlyPost, mergeLinkedPost, postsForProfileGrid, postsForViewer, splitProfilePosts } from "./profilePosts.ts";

describe("postsForProfileGrid", () => {
  it("keeps a caption-only post that the photo grid used to drop", () => {
    const posts = [
      { id: "text", media_url: null, content: "First day on Ether" },
      { id: "empty", media_url: null, content: "   " },
      { id: "photo", media_url: "https://cdn.example/photo.jpg", content: null },
    ];

    assert.deepEqual(
      postsForProfileGrid(posts).map((post) => post.id),
      ["text", "photo"],
    );
  });

  it("keeps a video-link post that has no uploaded file", () => {
    const posts = [
      { id: "youtube", media_url: null, content: null, embed_provider: "youtube", embed_video_id: "aqz-KE-bpKQ" },
      { id: "poison", media_url: null, content: null, embed_provider: "instagram", embed_video_id: "aqz-KE-bpKQ" },
    ];

    assert.deepEqual(
      postsForProfileGrid(posts).map((post) => post.id),
      ["youtube"],
    );
  });
});

const founder = "15a45673-0000-4000-8000-000000000001";
const postId = "ee9f2c7a-5df2-49d9-ae5d-c63e2ca03493";

describe("profile post links", () => {
  it("does not wipe the owner's posts when a block flag is set", () => {
    const posts = [{ id: postId }];
    assert.deepEqual(postsForViewer(posts, founder, founder, true), posts);
    assert.deepEqual(postsForViewer(posts, "tester", founder, true), []);
  });

  it("keeps a linked post on the profile when the list query omitted it", () => {
    const linked = { id: postId, user_id: founder };
    assert.deepEqual(mergeLinkedPost([], linked, founder), [linked]);
    assert.equal(mergeLinkedPost([linked], linked, founder).length, 1);
    assert.deepEqual(mergeLinkedPost([], linked, "someone-else"), []);
  });
});

describe("isTextOnlyPost", () => {
  it("treats a caption with no media as a text post", () => {
    assert.equal(isTextOnlyPost({ media_url: null, media_type: "text", content: "I like ether better than IG already" }), true);
    assert.equal(isTextOnlyPost({ media_url: null, content: "  hello  " }), true);
  });

  it("does not treat photos, videos, or linked clips as text posts", () => {
    assert.equal(isTextOnlyPost({ media_url: "https://cdn.example/photo.jpg", media_type: "photo", content: "caption" }), false);
    assert.equal(isTextOnlyPost({ media_url: "https://cdn.example/clip.mp4", media_type: "video", content: null }), false);
    assert.equal(isTextOnlyPost({ media_url: null, content: null, embed_provider: "youtube", embed_video_id: "aqz-KE-bpKQ" }), false);
    assert.equal(isTextOnlyPost({ media_url: null, content: "   " }), false);
  });
});

describe("splitProfilePosts", () => {
  it("puts written posts in their own list, newest first, and keeps media order", () => {
    const { text, media } = splitProfilePosts([
      { id: "old-thought", media_url: null, media_type: "text", content: "first", created_at: "2026-11-01T10:00:00Z" },
      { id: "photo", media_url: "https://cdn.example/photo.jpg", media_type: "photo", content: "set", created_at: "2026-11-02T10:00:00Z" },
      { id: "new-thought", media_url: null, content: "latest", created_at: "2026-11-30T10:00:00Z" },
      { id: "video", media_url: "https://cdn.example/b.mp4", media_type: "video", created_at: "2026-11-03T10:00:00Z" },
      { id: "yt", media_url: null, embed_provider: "youtube", embed_video_id: "aqz-KE-bpKQ", created_at: "2026-11-04T10:00:00Z" },
      { id: "blank", media_url: null, content: "  ", created_at: "2026-12-01T10:00:00Z" },
    ]);
    assert.deepEqual(text.map((post) => post.id), ["new-thought", "old-thought"]);
    assert.deepEqual(media.map((post) => post.id), ["photo", "video", "yt"]);
  });

  it("sorts by the time the caller gives, e.g. when a post was reposted", () => {
    const posts = [
      { id: "a", media_url: null, content: "a", created_at: "2026-11-30T00:00:00Z", shared: "2026-11-01T00:00:00Z" },
      { id: "b", media_url: null, content: "b", created_at: "2026-10-01T00:00:00Z", shared: "2026-11-29T00:00:00Z" },
    ];
    assert.deepEqual(splitProfilePosts(posts, (post) => post.shared).text.map((post) => post.id), ["b", "a"]);
  });
});

