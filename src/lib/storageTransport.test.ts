import { test } from "node:test";
import assert from "node:assert/strict";
import { objectUrl, progressRatio, storageError } from "./storageTransport.ts";

test("progress uses the known file size when the XHR is not length-computable", () => {
  assert.equal(progressRatio(3 * 1024 * 1024, 0, false, 6 * 1024 * 1024), 0.5);
  assert.equal(progressRatio(6 * 1024 * 1024, 6 * 1024 * 1024, true, 6 * 1024 * 1024), 1);
  assert.equal(progressRatio(0, 0, false, 0), null);
});

test("object URLs encode each path segment", () => {
  assert.equal(
    objectUrl("https://example.supabase.co/", "media", "user/clip 1.mov"),
    "https://example.supabase.co/storage/v1/object/media/user/clip%201.mov",
  );
});

test("an empty network error is a plain lost-connection message", () => {
  assert.equal(storageError(0, "").message, "Network connection lost");
});
