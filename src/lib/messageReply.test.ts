import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { REPLY_MISSING_TEXT, REPLY_SNIPPET_MAX, messageInsertRow, replySnippet, resolveReply, type ReplySource } from "./messageReply.ts";

const me = "me";
const base = (over: Partial<ReplySource>): ReplySource => ({
  id: "m1", sender_id: "them", content: "See you at 8", media_type: null, profile: { display_name: "Cadre Wallace" }, ...over,
});

describe("resolveReply", () => {
  it("is null for a message that is not a reply", () => {
    assert.equal(resolveReply(null, new Map(), me), null);
  });
  it("quotes a loaded original with its author", () => {
    const loaded = new Map([["m1", base({})]]);
    assert.deepEqual(resolveReply("m1", loaded, me), { kind: "found", id: "m1", author: "Cadre Wallace", text: "See you at 8" });
  });
  it("calls your own message You", () => {
    const loaded = new Map([["m1", base({ sender_id: me })]]);
    const preview = resolveReply("m1", loaded, me);
    assert.equal(preview?.kind === "found" && preview.author, "You");
  });
  it("falls back when the original is gone or not loaded", () => {
    assert.deepEqual(resolveReply("gone", new Map(), me), { kind: "missing" });
    assert.ok(REPLY_MISSING_TEXT.length > 0);
  });
});

describe("replySnippet", () => {
  it("flattens and clips long text", () => {
    const text = replySnippet(base({ content: `line one\n\n${"x".repeat(300)}` }));
    assert.equal(text.length, REPLY_SNIPPET_MAX);
    assert.ok(text.startsWith("line one x"));
    assert.ok(text.endsWith("…"));
  });
  it("names media and shares instead of showing nothing", () => {
    assert.equal(replySnippet(base({ content: null, media_type: "image" })), "Photo");
    assert.equal(replySnippet(base({ content: null, media_type: "image", media_urls: ["a", "b", "c"] })), "3 photos");
    assert.equal(replySnippet(base({ content: null, media_type: "video" })), "Video");
    assert.equal(replySnippet(base({ content: null, media_type: "audio" })), "Voice message");
    assert.equal(replySnippet(base({ content: null, shared_post_id: "p" })), "Shared post");
    assert.equal(replySnippet(base({ content: "   " })), "Message");
  });
});

describe("messageInsertRow", () => {
  it("sends reply_to_id only when replying", () => {
    const plain = messageInsertRow({ conversationId: "c", senderId: "u", content: "hi" });
    assert.equal("reply_to_id" in plain, false);
    const reply = messageInsertRow({ conversationId: "c", senderId: "u", content: "hi", replyToId: "m1" });
    assert.equal(reply.reply_to_id, "m1");
    assert.equal(reply.content, "hi");
  });
  it("stores empty text as null", () => {
    assert.equal(messageInsertRow({ conversationId: "c", senderId: "u", content: "" }).content, null);
  });
});
