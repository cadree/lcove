// Opens a thread with the keyboard up and checks the layout, in two worlds:
//   MODE=native  Emulates the iOS app bridge. The Keyboard plugin behaves as in
//                node_modules/@capacitor/keyboard/ios/.../Keyboard.m: keyboardWillShow at once,
//                then (animation + 0.2s later) the resize mode acts, and "body" mode sets
//                document.body.style.height = windowHeight - keyboardHeight. Resize starts as
//                "body", the value in capacitor.config.ts.
//   MODE=web     iPhone Safari: the visual viewport shrinks, the layout viewport stays full height.
// Pass: the composer sits on the keyboard, the header stays at the top, and the message list keeps
// real height (90px or more: a 320px phone with its keyboard open has 100 to 150px). Needs `vite` (dev build for the fixture session) on ROOT.
// THREAD=project opens the project group chat instead of the direct thread.
// Usage: MODE=native OUT=dir node scripts/chat-keyboard-check.mjs
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { mockSupabase, signedIn } from "./app-audit-walk.mjs";

const root = process.env.ROOT || "http://127.0.0.1:8081";
const out = process.env.OUT || "/tmp/chat-keyboard-check";
const mode = process.env.MODE || "native";
const thread = process.env.THREAD === "project" ? "Call sheet is in the project chat." : "See you after the mixer.";
const label = process.env.LABEL || mode;
const sizes = [
  { width: 390, height: 844, keyboard: 336 },
  { width: 320, height: 568, keyboard: 260 },
];
mkdirSync(out, { recursive: true });

const nativeBridge = () => {
  const listeners = {};
  const state = { resize: "body", paddingBottom: 0, timer: 0, log: [] };
  const emit = (event, data) => (listeners[event] || []).forEach((cb) => cb(data));
  const updateFrame = () => {
    // Keyboard.m _updateFrame, ResizeBody branch.
    if (state.resize === "body") document.body.style.height = state.paddingBottom > 0 ? `${innerHeight - state.paddingBottom}px` : "";
  };
  const setKeyboardHeight = (height, delay) => {
    if (state.paddingBottom === height) return;
    state.paddingBottom = height;
    clearTimeout(state.timer);
    if (delay === 0) updateFrame();
    else state.timer = setTimeout(updateFrame, delay * 1000);
  };
  window.__nativeKeyboard = {
    state,
    show(height) { setKeyboardHeight(height, 0.25 + 0.2); emit("keyboardWillShow", { keyboardHeight: height }); setTimeout(() => emit("keyboardDidShow", { keyboardHeight: height }), 250); },
    hide() { setKeyboardHeight(0, 0.01); setTimeout(() => emit("keyboardWillHide"), 0); },
  };
  window.webkit = { messageHandlers: { bridge: { postMessage() {} } } };
  window.Capacitor = {
    PluginHeaders: [{ name: "Keyboard", methods: [
      { name: "addListener", rtype: "callback" }, { name: "removeListener", rtype: "promise" },
      { name: "setResizeMode", rtype: "promise" }, { name: "getResizeMode", rtype: "promise" },
      { name: "show", rtype: "promise" }, { name: "hide", rtype: "promise" }, { name: "setAccessoryBarVisible", rtype: "promise" }, { name: "setStyle", rtype: "promise" } ] }],
    nativeCallback(plugin, method, options, callback) {
      if (plugin === "Keyboard" && method === "addListener") { (listeners[options.eventName] ||= []).push(callback); return Promise.resolve(options.eventName); }
      return Promise.resolve();
    },
    nativePromise(plugin, method, options) {
      if (plugin === "Keyboard") {
        state.log.push(method + (options?.mode ? `:${options.mode}` : ""));
        if (method === "setResizeMode") state.resize = options.mode;
        if (method === "getResizeMode") return Promise.resolve({ mode: state.resize });
      }
      return Promise.resolve({});
    },
  };
};

const fakeViewport = () => {
  const target = new EventTarget();
  let keyboard = 0;
  const viewport = {
    get width() { return innerWidth; }, get height() { return innerHeight - keyboard; },
    get offsetTop() { return 0; }, get offsetLeft() { return 0; }, get pageTop() { return scrollY; }, get pageLeft() { return scrollX; }, get scale() { return 1; },
    addEventListener: target.addEventListener.bind(target), removeEventListener: target.removeEventListener.bind(target), dispatchEvent: target.dispatchEvent.bind(target),
  };
  Object.defineProperty(window, "visualViewport", { configurable: true, get: () => viewport });
  window.__webKeyboard = (height) => { keyboard = height; target.dispatchEvent(new Event("resize")); };
};

const browser = await chromium.launch({ channel: "chrome" });
const results = [];
try {
  for (const size of sizes) {
    const context = await browser.newContext({ colorScheme: "dark", viewport: { width: size.width, height: size.height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    await signedIn(context);
    await context.addInitScript(mode === "native" ? nativeBridge : fakeViewport);
    const page = await context.newPage();
    await mockSupabase(page);
    const errors = [];
    page.on("pageerror", (e) => { if (!/plugin is not implemented/.test(e.message)) errors.push(e.message); });
    await page.goto(root + "/messages");
    await page.getByText(thread).first().click();
    const box = page.getByPlaceholder(/message/i).last();
    await box.waitFor();
    await page.waitForTimeout(500);
    const measure = () => page.evaluate(() => {
      const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom), height: Math.round(b.height) }; };
      const shell = document.querySelector(".ether-thread-shell");
      const field = document.querySelector("textarea");
      const list = shell.querySelector("[data-testid=chat-message-list]");
      const composer = document.querySelector("[data-testid=message-composer]") || field.closest("div.border-t") || field.parentElement.parentElement;
      return { innerHeight, shell: r(shell), list: r(list), composer: r(composer), field: r(field), bodyHeight: document.body.style.height || "(css)", bodyPad: getComputedStyle(document.body).paddingBottom };
    });
    const closed = await measure();
    await page.screenshot({ path: `${out}/${label}-${size.width}-closed.png` });
    await box.focus();
    await page.evaluate(([m, h]) => (m === "native" ? window.__nativeKeyboard.show(h) : window.__webKeyboard(h)), [mode, size.keyboard]);
    await page.waitForTimeout(1400);
    const open = await measure();
    const resizeMode = mode === "native" ? await page.evaluate(() => window.__nativeKeyboard.state.resize) : "n/a";
    await box.pressSequentially("hi there", { delay: 20 });
    // Paint the keyboard so the screenshot reads like the phone.
    await page.evaluate(([h, w]) => { const k = document.createElement("div"); k.id = "fake-kb"; k.style.cssText = `position:fixed;left:0;right:0;bottom:0;height:${h}px;background:#2a2a30;color:#888;font:14px sans-serif;display:flex;align-items:center;justify-content:center;z-index:99999`; k.textContent = `keyboard (${h}px)`; document.body.appendChild(k); }, [size.keyboard, size.width]);
    await page.screenshot({ path: `${out}/${label}-${size.width}-keyboard.png` });
    await page.evaluate(() => document.getElementById("fake-kb")?.remove());
    await box.blur();
    await page.evaluate((m) => (m === "native" ? window.__nativeKeyboard.hide() : window.__webKeyboard(0)), mode);
    await page.waitForTimeout(900);
    const after = await measure();
    const keyboardTop = size.height - size.keyboard;
    const checks = {
      composerOnKeyboard: Math.abs(open.composer.bottom - keyboardTop) <= 4,
      // The field sits in the pill, a tight gap above the keys — not a leftover safe-area pad.
      fieldNearKeyboard: open.field.bottom <= keyboardTop && keyboardTop - open.field.bottom <= 16,
      headerAtTop: open.shell.top === 0,
      listKeepsRoom: open.list.height >= 90,
      closedAfterHide: Math.abs(after.composer.bottom - closed.composer.bottom) <= 2 && after.bodyHeight === closed.bodyHeight,
    };
    results.push({ width: size.width, keyboardTop, resizeMode, closed, open, after, checks, errors: errors.slice(0, 3) });
    await context.close();
  }
} finally {
  await browser.close();
}
writeFileSync(`${out}/${label}.json`, JSON.stringify(results, null, 1));
for (const r of results) {
  console.log(`${label} ${r.width}px keyboardTop=${r.keyboardTop} resize=${r.resizeMode}`);
  console.log("  closed composer.bottom", r.closed.composer.bottom, "list.h", r.closed.list.height);
  console.log("  open   composer.bottom", r.open.composer.bottom, "list.h", r.open.list.height, "shell", JSON.stringify(r.open.shell), "bodyH", r.open.bodyHeight, "bodyPad", r.open.bodyPad);
  console.log("  checks", JSON.stringify(r.checks), r.errors.length ? `errors ${r.errors}` : "");
}
if (process.env.EXPECT === "fail") process.exit(0);
assert.ok(results.every((r) => Object.values(r.checks).every(Boolean)), "composer layout with keyboard");
console.log(`chat keyboard check (${label}): OK`);
