import assert from "node:assert/strict";
import test from "node:test";
import { noticePath } from "./noticePath.ts";

test("vouch notices open the vouches section", () => {
  assert.equal(noticePath({ type: "vouch", data: { path: "/profile?section=vouches" } }), "/profile?section=vouches");
  assert.equal(noticePath({ type: "vouch", data: { path: "/profile?section=credits" } }), null);
});

test("credit notices open the credits section", () => {
  assert.equal(noticePath({ type: "credit", data: { path: "/profile?section=credits" } }), "/profile?section=credits");
});

test("unknown types and odd paths open nothing", () => {
  assert.equal(noticePath({ type: "like", data: { path: "/profile?section=credits" } }), null);
  assert.equal(noticePath({ type: "credit", data: { path: "https://evil.example" } }), null);
  assert.equal(noticePath({ type: "credit", data: { path: "/profile?section=credits&x=1" } }), null);
  assert.equal(noticePath({ type: "credit", data: null }), null);
  assert.equal(noticePath({ type: "credit" }), null);
});

test("listening party notices open the party page", () => {
  const id = "fc763621-2cb7-45ae-b764-26d6708f936a";
  assert.equal(noticePath({ type: "listening_party", data: { url: `/party/${id}`, party_id: id } }), `/party/${id}`);
  assert.equal(noticePath({ type: "listening_party", data: { path: `/party/${id}` } }), `/party/${id}`);
  assert.equal(noticePath({ type: "listening_party", data: { url: "https://etherbylcove.com/party/"+id } }), null);
  assert.equal(noticePath({ type: "listening_party", data: { url: "/feed" } }), null);
  assert.equal(noticePath({ type: "message", data: { url: `/party/${id}` } }), null);
});
