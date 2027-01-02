import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createErrorReporter, MAX_REPORTS_PER_SESSION, type ErrorReport } from "./errorReporter.ts";
import {
  alertBody,
  buildReport,
  fingerprintOf,
  isNoise,
  LIMITS,
  normalizeRoute,
  scrub,
  topFrame,
} from "../../supabase/functions/_shared/client-error.mjs";

const context = () => ({ route: "/feed", platform: "web", userId: null });

function reporter() {
  const sent: ErrorReport[] = [];
  return { sent, report: createErrorReporter({ send: (r) => sent.push(r), context }) };
}

describe("client reporter", () => {
  it("reports the same error once per session", () => {
    const { sent, report } = reporter();
    const boom = new Error("boom");
    report("error", boom);
    report("error", boom);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].message, "boom");
    assert.equal(sent[0].route, "/feed");
  });

  it("stops after a handful of different errors", () => {
    const { sent, report } = reporter();
    for (let i = 0; i < 20; i++) report("error", new Error("bug " + i));
    assert.equal(sent.length, MAX_REPORTS_PER_SESSION);
  });

  it("skips ResizeObserver, extension and plain network noise", () => {
    const { sent, report } = reporter();
    report("error", "ResizeObserver loop completed with undelivered notifications.");
    report("error", new Error("x"), { filename: "chrome-extension://abc/content.js" });
    report("unhandledrejection", new TypeError("Failed to fetch"));
    report("unhandledrejection", new DOMException("The operation was aborted.", "AbortError"));
    report("error", "Script error.");
    assert.equal(sent.length, 0);
  });

  it("keeps real fetch bugs such as a stale lazy chunk", () => {
    const { sent, report } = reporter();
    report("unhandledrejection", new TypeError("Failed to fetch dynamically imported module: /assets/Feed-abc.js"));
    assert.equal(sent.length, 1);
  });

  it("never throws, even when sending or context fails", () => {
    const boom = () => {
      throw new Error("down");
    };
    createErrorReporter({ send: boom, context })("error", new Error("a"));
    createErrorReporter({ send: () => {}, context: boom })("error", new Error("b"));
  });

  it("describes non-Error rejections and adds the component stack for render crashes", () => {
    const { sent, report } = reporter();
    report("unhandledrejection", { message: "row not found", code: "PGRST116" });
    report("react", new Error("render"), { componentStack: "\n    at Feed" });
    assert.equal(sent[0].message, "row not found");
    assert.match(sent[1].stack, /--- components ---\n\s+at Feed/);
  });
});

describe("server grouping", () => {
  const chrome = "TypeError: x is undefined\n    at f (https://etherbylcove.com/assets/Feed-DxK3a9Qz.js:1:2345)\n    at g (https://etherbylcove.com/assets/index-AAAA1111.js:9:9)";
  const safari = "f@capacitor://localhost/assets/Feed-ZZZZ9999.js:77:12\ng@capacitor://localhost/assets/index-B.js:1:1";

  it("finds the top frame file without hash, line or origin", () => {
    assert.equal(topFrame(chrome), "Feed.js");
    assert.equal(topFrame(safari), "Feed.js");
    assert.equal(topFrame("no frames"), "no-frame");
  });

  it("gives one fingerprint across builds, browsers, ids and query strings", async () => {
    const a = await fingerprintOf({ message: "Row 123 missing", stack: chrome, route: "/event/123e4567-e89b-12d3-a456-426614174000?x=1" });
    const b = await fingerprintOf({ message: "Row 98 missing", stack: safari, route: "/event/aaaaaaaa-e89b-12d3-a456-426614174000" });
    const c = await fingerprintOf({ message: "Row 98 missing", stack: safari, route: "/feed" });
    assert.equal(a, b);
    assert.notEqual(a, c);
    assert.match(a, /^[0-9a-f]{16}$/);
  });

  it("normalizes ids in routes", () => {
    assert.equal(normalizeRoute("/profile/42/edit?tab=1#x"), "/profile/:id/edit");
    assert.equal(normalizeRoute("/"), "/");
  });

  it("scrubs emails, tokens and JWTs, and cuts to length", () => {
    const text = scrub("a@b.com https://x/?access_token=abc123 eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.c2lnbmF0dXJlc2ln", 500);
    assert.doesNotMatch(text, /a@b\.com|abc123|eyJhbGci/);
    assert.equal(scrub("x".repeat(9999), 10).length, 10);
  });

  it("rejects junk and cleans fields", async () => {
    assert.equal(await buildReport(null), null);
    assert.equal(await buildReport([]), null);
    assert.equal(await buildReport({ message: "  " }), null);
    const ok = await buildReport({
      message: "m".repeat(5000),
      stack: "s".repeat(50000),
      route: "/a/" + "b".repeat(1000),
      source: "nope",
      platform: "toaster",
      app_version: "<script>",
      user_id: "not-a-uuid",
    });
    assert.ok(ok);
    assert.equal(ok.message.length, LIMITS.message);
    assert.equal(ok.stack.length, LIMITS.stack);
    assert.ok(ok.route.length <= LIMITS.route);
    assert.equal(ok.source, "error");
    assert.equal(ok.platform, "web");
    assert.equal(ok.app_version, "unknown");
    assert.equal(ok.user_id, null);
  });

  it("flags noise on the server too", () => {
    assert.equal(isNoise({ message: "ResizeObserver loop limit exceeded" }), true);
    assert.equal(isNoise({ message: "real bug", stack: "at x (moz-extension://abc/y.js:1:1)" }), true);
    assert.equal(isNoise({ message: "real bug", stack: chrome }), false);
  });

  it("builds the alert body the routine receives", () => {
    const body = alertBody("new", {
      fingerprint: "abc",
      message: "boom",
      stack_snippet: "at f",
      route: "/feed",
      app_versions: ["1.0.6-web.21"],
      platforms: ["ios"],
      event_count: 1,
      distinct_users: 0,
      first_seen: "t1",
      last_seen: "t2",
    });
    assert.equal(body.event, "ether_crash_alert");
    assert.equal(body.reason, "new");
    assert.equal(body.summary, "boom | /feed | 1 report, 0 signed-in users");
    assert.equal(body.count, 1);
  });
});
