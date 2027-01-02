import { test } from "node:test";
import assert from "node:assert/strict";
import { createWebViewXhr, webViewXhrConstructor } from "./webViewXhr.ts";

test("uses the real WebView XHR when Capacitor left it on window", () => {
  const previousWindow = (globalThis as { window?: unknown }).window;
  const previousXhr = globalThis.XMLHttpRequest;
  class FakeXhr {}
  class BridgedXhr {}
  (globalThis as { window: unknown; XMLHttpRequest: unknown }).window = {
    XMLHttpRequest: BridgedXhr,
    CapacitorWebXMLHttpRequest: { fullObject: FakeXhr },
  };
  (globalThis as { XMLHttpRequest: unknown }).XMLHttpRequest = BridgedXhr;
  try {
    assert.equal(webViewXhrConstructor(), FakeXhr);
    assert.ok(createWebViewXhr() instanceof FakeXhr);
  } finally {
    (globalThis as { XMLHttpRequest: unknown }).XMLHttpRequest = previousXhr;
    if (previousWindow === undefined) delete (globalThis as { window?: unknown }).window;
    else (globalThis as { window: unknown }).window = previousWindow;
  }
});

test("falls back to XMLHttpRequest when the Capacitor hook is absent", () => {
  assert.equal(webViewXhrConstructor(), XMLHttpRequest);
});
