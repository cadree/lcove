import { test } from "node:test";
import assert from "node:assert/strict";
import { uploadFileName } from "./uploadFileName.ts";

test("keeps plain iPhone names", () => {
  assert.equal(uploadFileName("IMG_1234.MOV"), "IMG_1234.mov");
});

test("replaces spaces, accents and emoji", () => {
  assert.equal(uploadFileName("Live at Café 🎤 (1).jpg"), "Live-at-Cafe-1.jpg");
});

test("falls back when nothing usable is left", () => {
  assert.equal(uploadFileName("🎤🎤.png", "photo"), "photo.png");
});
