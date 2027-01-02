// DM thread space before/after shots. Keyboard is simulated the way the
// native app does (Capacitor Keyboard bridge + useNativeKeyboardInset).
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import { mockSupabase, signedIn } from "./app-audit-walk.mjs";
import { chatFixtures } from "./chat-features-shots.mjs";

const root = process.env.ROOT || "http://127.0.0.1:8091";
const out = process.env.OUT || "/workspace/ether-audit/dm-thread-space-nov28/screens";
const label = process.env.LABEL || "before";
const iphone = process.env.IPHONE === "1";
mkdirSync(out, { recursive: true });

const nativeBridge = () => {
  const listeners = {};
  const state = { resize: "body", paddingBottom: 0, timer: 0, log: [] };
  const emit = (event, data) => (listeners[event] || []).forEach((cb) => cb(data));
  const updateFrame = () => {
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
        if (method === "setResizeMode") state.resize = options.mode;
        if (method === "getResizeMode") return Promise.resolve({ mode: state.resize });
      }
      return Promise.resolve({});
    },
  };
};

const paintKeyboard = (h) => {
  const existing = document.getElementById("fake-kb");
  if (existing) existing.remove();
  const k = document.createElement("div");
  k.id = "fake-kb";
  k.style.cssText = `position:fixed;left:0;right:0;bottom:0;height:${h}px;background:#2a2a30;color:#888;font:13px sans-serif;display:flex;align-items:center;justify-content:center;z-index:99999;pointer-events:none`;
  k.textContent = "keyboard";
  document.body.appendChild(k);
};

// Simulate iOS contentInset:always (webview content shifted down by the
// status-bar safe area) plus env(safe-area-inset-top) on the thread shell.
const applyIphoneChrome = ({ inset = 47, markNative = false } = {}) => {
  const rootEl = document.getElementById("root");
  if (rootEl) {
    rootEl.style.marginTop = `${inset}px`;
    rootEl.style.height = `calc(100% - ${inset}px)`;
    rootEl.style.maxHeight = `calc(100% - ${inset}px)`;
  }
  document.documentElement.style.background = "#080808";
  document.body.style.background = "#080808";
  if (markNative) document.documentElement.classList.add("ether-ios-native");
  const shell = document.querySelector(".ether-thread-shell");
  if (shell && !markNative) {
    // Before the fix: CSS still adds the same safe-area on top of contentInset.
    shell.style.paddingTop = `${inset}px`;
  }
};

const measure = () => {
  const r = (el) => {
    if (!el) return null;
    const b = el.getBoundingClientRect();
    return { top: Math.round(b.top), bottom: Math.round(b.bottom), height: Math.round(b.height), x: Math.round(b.x) };
  };
  const cs = (el, prop) => (el ? getComputedStyle(el)[prop] : null);
  const html = document.documentElement;
  const main = document.querySelector("main");
  const shell = document.querySelector(".ether-thread-shell");
  const header = document.querySelector("[data-testid=chat-thread-header]")
    || shell?.querySelector(":scope > div");
  const list = document.querySelector("[data-testid=chat-message-list]");
  const field = document.querySelector("textarea");
  const composer = document.querySelector("[data-testid=message-composer]");
  const kb = document.getElementById("fake-kb");
  const actionRows = list ? [...list.querySelectorAll("[data-message-id] .mt-0\\.5, [data-message-id] button[aria-label='Message options']")].slice(0, 8) : [];
  // Prefer the time/action row under each bubble.
  const rows = list ? [...list.querySelectorAll("[data-message-id]")].map((msg) => {
    const row = [...msg.querySelectorAll("div")].find((d) => d.querySelector("[aria-label='Message options'], [aria-label='Report message']"));
    return r(row);
  }).filter(Boolean) : [];
  const bubbles = list ? [...list.querySelectorAll("[data-message-id]")].map((el) => {
    const b = el.getBoundingClientRect();
    const clip = list.getBoundingClientRect();
    const top = Math.max(b.top, clip.top);
    const bottom = Math.min(b.bottom, clip.bottom);
    return Math.max(0, bottom - top);
  }) : [];
  const visibleBubblePx = Math.round(bubbles.reduce((a, b) => a + b, 0));
  return {
    innerHeight,
    htmlClass: html.className,
    htmlPaddingTop: cs(html, "paddingTop"),
    mainPaddingTop: cs(main, "paddingTop"),
    shellPaddingTop: cs(shell, "paddingTop"),
    shell: r(shell),
    header: r(header),
    headerPad: header ? `${cs(header, "paddingTop")} ${cs(header, "paddingRight")} ${cs(header, "paddingBottom")} ${cs(header, "paddingLeft")}` : null,
    headerBorder: header ? cs(header, "borderBottomWidth") : null,
    list: r(list),
    listPad: list ? `${cs(list, "paddingTop")} ${cs(list, "paddingBottom")}` : null,
    visibleMessagePx: list ? Math.round(list.getBoundingClientRect().height) : 0,
    visibleBubblePx,
    composer: r(composer),
    field: r(field),
    composerPad: composer ? cs(composer, "padding") : null,
    composerBorder: composer ? cs(composer, "borderTopWidth") : null,
    gapLastToComposer: (() => {
      const last = list?.querySelector("[data-message-id]:last-of-type");
      return last && composer ? Math.round(composer.getBoundingClientRect().top - last.getBoundingClientRect().bottom) : null;
    })(),
    gapComposerToKeyboard: composer && kb
      ? Math.round(kb.getBoundingClientRect().top - composer.getBoundingClientRect().bottom)
      : (composer ? Math.round(innerHeight - composer.getBoundingClientRect().bottom) : null),
    actionRows: rows,
    kb: r(kb),
    rootMarginTop: document.getElementById("root")?.style.marginTop || "",
  };
};

const sizes = [
  { width: 390, height: 844, keyboard: 336 },
  { width: 320, height: 568, keyboard: 260 },
];
const measures = [];

const browser = await chromium.launch({
  executablePath: "/usr/bin/google-chrome-stable",
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
try {
  for (const size of sizes) {
    if (iphone && size.width !== 390) continue;
    const context = await browser.newContext({
      colorScheme: "dark",
      viewport: { width: size.width, height: size.height },
      hasTouch: true,
      isMobile: true,
      deviceScaleFactor: 2,
    });
    await signedIn(context);
    await context.addInitScript(nativeBridge);
    const page = await context.newPage();
    await mockSupabase(page, chatFixtures.extras);
    await page.goto(root + "/messages");
    await page.getByText("See you after the mixer.").first().click();
    const box = page.getByPlaceholder(/message/i).last();
    await box.waitFor();
    await page.waitForTimeout(700);
    await page.getByTestId("chat-message-list").evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await page.waitForTimeout(300);

    if (iphone) {
      await page.evaluate(applyIphoneChrome, { inset: 47, markNative: label.startsWith("after") });
      await page.waitForTimeout(100);
    }

    const shot = async (state) => {
      const path = `${out}/${label}-direct-${state}-${size.width}${iphone ? "-iphone" : ""}.png`;
      await page.screenshot({ path, animations: "disabled" });
      const m = await page.evaluate(measure);
      measures.push({ label, thread: "direct", state, width: size.width, iphone, ...m, path });
      console.log(`${label} direct ${state} ${size.width}${iphone ? " iphone" : ""}`, JSON.stringify({
        visibleMessagePx: m.visibleMessagePx,
        visibleBubblePx: m.visibleBubblePx,
        header: m.header,
        list: m.list,
        composer: m.composer,
        htmlPaddingTop: m.htmlPaddingTop,
        mainPaddingTop: m.mainPaddingTop,
        shellPaddingTop: m.shellPaddingTop,
        headerPad: m.headerPad,
        headerBorder: m.headerBorder,
        composerPad: m.composerPad,
        gapComposerToKeyboard: m.gapComposerToKeyboard,
        gapLast: m.gapLastToComposer,
        rootMarginTop: m.rootMarginTop,
        htmlClass: m.htmlClass,
      }));
    };

    await shot("closed");

    await box.focus();
    await page.evaluate((h) => window.__nativeKeyboard.show(h), size.keyboard);
    await page.waitForTimeout(1400);
    await page.evaluate(paintKeyboard, size.keyboard);
    if (iphone) {
      await page.evaluate(applyIphoneChrome, { inset: 47, markNative: label.startsWith("after") });
    }
    await page.waitForTimeout(100);
    await page.getByTestId("chat-message-list").evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await shot("keyboard");

    await page.evaluate(() => document.getElementById("fake-kb")?.remove());
    await context.close();
  }
} finally {
  await browser.close();
}
writeFileSync(`${out}/${label}${iphone ? "-iphone" : ""}-metrics.json`, JSON.stringify(measures, null, 2));
console.log("wrote", `${out}/${label}${iphone ? "-iphone" : ""}-metrics.json`);
