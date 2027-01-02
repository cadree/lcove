import { test } from "node:test";
import assert from "node:assert/strict";
import { isInsetWebView } from "./webViewInset.ts";

const phone = { innerWidth: 393, screenWidth: 393, screenHeight: 852 };

test("inset iOS WebView (contentInset always) is detected", () => {
  assert.equal(isInsetWebView({ iosApp: true, ...phone, innerHeight: 852 - 59 - 34 }), true);
});

test("full-screen iOS WebView is not marked", () => {
  assert.equal(isInsetWebView({ iosApp: true, ...phone, innerHeight: 852 }), false);
});

test("web and Android never get the class", () => {
  assert.equal(isInsetWebView({ iosApp: false, ...phone, innerHeight: 700 }), false);
});

test("landscape compares against the short screen side", () => {
  assert.equal(isInsetWebView({ iosApp: true, innerWidth: 852, innerHeight: 393, screenWidth: 393, screenHeight: 852 }), false);
});
