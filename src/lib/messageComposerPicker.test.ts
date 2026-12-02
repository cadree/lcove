import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const source = readFileSync(
  fileURLToPath(new URL("../components/messages/MessageComposer.tsx", import.meta.url)),
  "utf8",
);

describe("DM composer media picker", () => {
  it("does not mutate accept on one input, which React would reset when the keyboard hides", () => {
    assert.equal(/setAttribute\s*\(\s*["']accept["']/.test(source), false);
    assert.equal(/pickMedia\s*\(/.test(source), false);
  });

  it("uses a multiple image input and a separate single video/audio input", () => {
    assert.match(source, /accept="image\/\*"[\s\S]{0,80}multiple/);
    assert.match(source, /accept="video\/\*,audio\/\*"/);
    // The video/audio input must not also be multiple.
    const media = source.match(/accept="video\/\*,audio\/\*"[\s\S]{0,200}onChange=\{handleFileSelect\}[\s\S]{0,200}className=/);
    assert.ok(media, "expected a video/audio file input");
    assert.equal(/\bmultiple\b/.test(media[0]), false);
    // And no leftover mixed accept + multiple input.
    assert.equal(/accept="image\/\*,video\/\*/.test(source), false);
  });

  it("keeps file inputs visible to the OS picker, not display:none", () => {
    const inputs = [...source.matchAll(/<input[\s\S]*?>/g)].map((m) => m[0]).filter((tag) => /type="file"/.test(tag));
    assert.equal(inputs.length, 2);
    for (const tag of inputs) {
      assert.equal(/className="hidden"/.test(tag) || / hidden[\s/>]/.test(tag), false, tag);
    }
  });
});
