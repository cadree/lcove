import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { isMissingMediaHashRoutine, sha256Hex, TAKEN_DOWN_MEDIA_MESSAGE } from "./mediaHash.ts";

describe("media hash", () => {
  it("hashes bytes with SHA-256", async () => {
    const hex = await sha256Hex(new TextEncoder().encode("ether").buffer);
    assert.equal(hex, "8fe215591c32391ad99dcf732be3cc4b6fc9af3a5e92ec4f7c62f19d9b9683aa");
    assert.match(TAKEN_DOWN_MEDIA_MESSAGE, /already removed/);
  });

  it("treats a missing SQL routine as skippable", () => {
    assert.equal(isMissingMediaHashRoutine({ message: "function public.check_taken_down_media_hash does not exist" }), true);
    assert.equal(isMissingMediaHashRoutine({ code: "42883" }), true);
    assert.equal(isMissingMediaHashRoutine({ message: "hash is taken down" }), false);
  });

  it("ships the hash tables in the EE-4 migration, not an older one", () => {
    const sql = readFileSync("supabase/migrations/20261202120000_ee4_stripe_review_screening.sql", "utf8");
    assert.match(sql, /taken_down_media_hashes/);
    assert.match(sql, /media_upload_hashes/);
    assert.match(sql, /content_strikes/);
    assert.match(sql, /admin_review_report/);
    assert.match(sql, /p_target_type = 'story'/);
  });
});
