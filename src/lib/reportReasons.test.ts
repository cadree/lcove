import assert from "node:assert/strict";
import test from "node:test";
import { isAiViolationReport, isStrikeReason, REPORT_REASONS, REPORT_TARGET_TYPES, STRIKE_LIMIT } from "./reportReasons.ts";

test("AI-rule report reasons are the no-fake-AI violations", () => {
  assert.equal(isAiViolationReport("Fake or AI-generated person"), true);
  assert.equal(isAiViolationReport("Fully AI-generated scene passed off as real work"), true);
  assert.equal(isAiViolationReport("AI slop / spam promotion"), true);
  assert.equal(isAiViolationReport("AI-generated or fake content"), true);
  assert.equal(isAiViolationReport("Spam"), false);
  for (const reason of REPORT_REASONS) {
    assert.equal(typeof isAiViolationReport(reason), "boolean");
  }
});

test("report reasons include intellectual property and violent extremism", () => {
  assert.equal(REPORT_REASONS.includes("Intellectual property / copyright infringement"), true);
  assert.equal(REPORT_REASONS.includes("Violent extremism or terrorism"), true);
  assert.equal(isStrikeReason("Intellectual property / copyright infringement"), true);
  assert.equal(isStrikeReason("Plagiarized or stolen work"), true);
  assert.equal(isStrikeReason("Violent extremism or terrorism"), true);
  assert.equal(isStrikeReason("Spam"), false);
  assert.equal(STRIKE_LIMIT, 3);
  assert.equal(REPORT_TARGET_TYPES.includes("story"), true);
});
