// Before/after shots for the DM keyboard-blank and growing-composer work.
// Keyboard is simulated the way the native app does (Capacitor Keyboard bridge).
// The "pan" cases also shift visualViewport.offsetTop, which is what iOS does
// when a thread is opened from Messages and the field is focused.
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import { mockSupabase, signedIn } from "./app-audit-walk.mjs";
import { chatFixtures } from "./chat-features-shots.mjs";

const root = process.env.ROOT || "http://127.0.0.1:8093";
const out = process.env.OUT || "/workspace/ether-audit/dm-keyboard-blank-nov28/screens";
const label = process.env.LABEL || "before";
mkdirSync(out, { recursive: true });

const LONG_DRAFT =
  "hey I wanted to write this out properly so you can actually read it instead of one long line that disappears off the side of the field probably didn't get to you";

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

// Simulate iOS panning the visual viewport so a focused field sits at the
// top of the visible area (the bug in Daridara's screenshot).
const panVisualViewport = (keyboardHeight, offsetTop) => {
  const target = new EventTarget();
  const layoutH = window.innerHeight;
  const visualH = Math.max(0, layoutH - keyboardHeight);
  const viewport = {
    get width() { return window.innerWidth; },
    get height() { return visualH; },
    get offsetTop() { return offsetTop; },
    get offsetLeft() { return 0; },
    get pageTop() { return window.scrollY + offsetTop; },
    get pageLeft() { return 0; },
    get scale() { return 1; },
    addEventListener: target.addEventListener.bind(target),
    removeEventListener: target.removeEventListener.bind(target),
    dispatchEvent: target.dispatchEvent.bind(target),
  };
  Object.defineProperty(window, "visualViewport", { configurable: true, get: () => viewport });
  // iOS also scrolls the document in some launch-from-Messages cases.
  const composer = document.querySelector("[data-testid=message-composer]");
  if (composer) {
    const top = composer.getBoundingClientRect().top;
    if (top > offsetTop + 8) window.scrollBy({ top: top - offsetTop - 8, behavior: "instant" });
  }
  target.dispatchEvent(new Event("resize"));
  target.dispatchEvent(new Event("scroll"));
};

const measure = () => {
  const r = (el) => {
    if (!el) return null;
    const b = el.getBoundingClientRect();
    return { top: Math.round(b.top), bottom: Math.round(b.bottom), height: Math.round(b.height), width: Math.round(b.width) };
  };
  const header = document.querySelector("[data-testid=chat-thread-header]");
  const list = document.querySelector("[data-testid=chat-message-list]");
  const composer = document.querySelector("[data-testid=message-composer]");
  const field = document.querySelector("[data-testid=message-composer] textarea") || document.querySelector("textarea");
  const kb = document.getElementById("fake-kb");
  const vp = window.visualViewport;
  const fieldOverflow = field ? { scrollWidth: field.scrollWidth, clientWidth: field.clientWidth, scrollHeight: field.scrollHeight, clientHeight: field.clientHeight } : null;
  const vpTop = vp ? vp.offsetTop : 0;
  const vpBottom = vp ? vp.offsetTop + vp.height : window.innerHeight;
  const visibleList = (() => {
    if (!list) return 0;
    const b = list.getBoundingClientRect();
    const top = Math.max(vpTop, b.top);
    const bottom = Math.min(vpBottom, b.bottom);
    return Math.max(0, Math.round(bottom - top));
  })();
  const inVisual = (el) => {
    if (!el) return false;
    const b = el.getBoundingClientRect();
    return b.bottom > vpTop + 1 && b.top < vpBottom - 1;
  };
  return {
    innerHeight: window.innerHeight,
    scrollY: Math.round(window.scrollY),
    htmlClass: document.documentElement.className,
    bodyHeight: document.body.style.height,
    visual: vp ? { height: Math.round(vp.height), offsetTop: Math.round(vp.offsetTop) } : null,
    header: r(header),
    list: r(list),
    visibleListPx: visibleList,
    composer: r(composer),
    field: r(field),
    fieldOverflow,
    fieldValue: field ? String(field.value).slice(0, 80) : null,
    kb: r(kb),
    headerVisible: inVisual(header),
    composerNearTop: composer ? (composer.getBoundingClientRect().top - vpTop) < 80 : null,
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

const openThread = async (page, { cold }) => {
  await mockSupabase(page, chatFixtures.extras);
  if (cold) {
    await page.goto(`${root}/messages?chat=conv-cadre`);
  } else {
    await page.goto(`${root}/messages`);
    await page.getByText("See you after the mixer.").first().click();
  }
  const box = page.getByPlaceholder(/message/i).last();
  await box.waitFor();
  await page.waitForTimeout(500);
  await page.getByTestId("chat-message-list").evaluate((el) => { el.scrollTop = el.scrollHeight; });
  return box;
};

try {
  for (const size of sizes) {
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

    // 1) Cold open into a thread (iMessage / universal-link style), keyboard
    //    plus a visualViewport pan that would hide the header.
    const box = await openThread(page, { cold: true });
    await box.focus();
    await page.evaluate((h) => window.__nativeKeyboard.show(h), size.keyboard);
    await page.waitForTimeout(1400);
    await page.evaluate(paintKeyboard, size.keyboard);
    const composerTop = await page.locator("[data-testid=message-composer]").evaluate((el) => Math.round(el.getBoundingClientRect().top));
    const pan = composerTop;
    await page.evaluate(({ keyboardHeight, offsetTop }) => {
      const target = new EventTarget();
      const layoutH = window.innerHeight;
      const visualH = Math.max(0, layoutH - keyboardHeight);
      const viewport = {
        get width() { return window.innerWidth; },
        get height() { return visualH; },
        get offsetTop() { return offsetTop; },
        get offsetLeft() { return 0; },
        get pageTop() { return window.scrollY + offsetTop; },
        get pageLeft() { return 0; },
        get scale() { return 1; },
        addEventListener: target.addEventListener.bind(target),
        removeEventListener: target.removeEventListener.bind(target),
        dispatchEvent: target.dispatchEvent.bind(target),
      };
      Object.defineProperty(window, "visualViewport", { configurable: true, get: () => viewport });
      const composer = document.querySelector("[data-testid=message-composer]");
      if (composer) {
        const top = composer.getBoundingClientRect().top;
        if (top > offsetTop + 8) window.scrollBy({ top: top - offsetTop - 8, behavior: "instant" });
      }
      target.dispatchEvent(new Event("resize"));
      target.dispatchEvent(new Event("scroll"));
      window.dispatchEvent(new Event("resize"));
    }, { keyboardHeight: size.keyboard, offsetTop: pan });
    await page.waitForTimeout(300);
    const panM = await page.evaluate(measure);
    await page.evaluate((offset) => {
      const root = document.getElementById("root");
      if (root) root.style.transform = `translateY(${-offset}px)`;
    }, pan);
    await page.waitForTimeout(50);
    const panPath = `${out}/${label}-cold-pan-keyboard-${size.width}.png`;
    await page.screenshot({ path: panPath, animations: "disabled" });
    await page.evaluate(() => {
      const root = document.getElementById("root");
      if (root) root.style.transform = "";
    });
    measures.push({ label, state: "cold-pan-keyboard", width: size.width, ...panM, path: panPath });
    console.log(`${label} cold-pan ${size.width}`, JSON.stringify({
      headerVisible: panM.headerVisible,
      composerNearTop: panM.composerNearTop,
      header: panM.header,
      list: panM.list,
      visibleListPx: panM.visibleListPx,
      composer: panM.composer,
      visual: panM.visual,
      scrollY: panM.scrollY,
      bodyHeight: panM.bodyHeight,
      htmlClass: panM.htmlClass,
    }));

    // 2) A long draft with the keyboard open: field should grow, not scroll sideways.
    // Reset viewport pan first by reload into the thread without a pan.
    await context.close();

    const context2 = await browser.newContext({
      colorScheme: "dark",
      viewport: { width: size.width, height: size.height },
      hasTouch: true,
      isMobile: true,
      deviceScaleFactor: 2,
    });
    await signedIn(context2);
    await context2.addInitScript(nativeBridge);
    const page2 = await context2.newPage();
    const box2 = await openThread(page2, { cold: false });
    await box2.focus();
    await page2.evaluate((h) => window.__nativeKeyboard.show(h), size.keyboard);
    await page2.waitForTimeout(1400);
    await page2.evaluate(paintKeyboard, size.keyboard);
    await box2.fill(LONG_DRAFT);
    await page2.waitForTimeout(200);
    await page2.getByTestId("chat-message-list").evaluate((el) => { el.scrollTop = el.scrollHeight; });
    const draftPath = `${out}/${label}-draft-keyboard-${size.width}.png`;
    await page2.screenshot({ path: draftPath, animations: "disabled" });
    const draftM = await page2.evaluate(measure);
    measures.push({ label, state: "draft-keyboard", width: size.width, ...draftM, path: draftPath });
    console.log(`${label} draft ${size.width}`, JSON.stringify({
      headerVisible: draftM.headerVisible,
      visibleListPx: draftM.visibleListPx,
      field: draftM.field,
      fieldOverflow: draftM.fieldOverflow,
      composer: draftM.composer,
      header: draftM.header,
    }));

    await page2.evaluate(() => document.getElementById("fake-kb")?.remove());
    await context2.close();
  }
} finally {
  await browser.close();
}

writeFileSync(`${out}/${label}-metrics.json`, JSON.stringify(measures, null, 2));
console.log("wrote", `${out}/${label}-metrics.json`);
