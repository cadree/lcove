// Before/after shots of the DM composer, keyboard open and closed.
// Reuses the chat feature fixtures and the native keyboard bridge from chat-keyboard-check.
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import { mockSupabase, signedIn } from "./app-audit-walk.mjs";
import { chatFixtures } from "./chat-features-shots.mjs";

const root = process.env.ROOT || "http://127.0.0.1:8081";
const out = process.env.OUT || "/workspace/ether-audit/dm-composer-nov28/screens";
const label = process.env.LABEL || "v2-after";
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
  const k = document.createElement("div");
  k.id = "fake-kb";
  k.style.cssText = `position:fixed;left:0;right:0;bottom:0;height:${h}px;background:#2a2a30;color:#888;font:13px sans-serif;display:flex;align-items:center;justify-content:center;z-index:99999;pointer-events:none`;
  k.textContent = "keyboard";
  document.body.appendChild(k);
};

const measure = () => {
  const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom), height: Math.round(b.height) }; };
  const shell = document.querySelector(".ether-thread-shell");
  const field = document.querySelector("textarea");
  const list = document.querySelector("[data-testid=chat-message-list]");
  const composer = document.querySelector("[data-testid=message-composer]") || field?.closest("div.border-t") || field?.parentElement?.parentElement;
  const last = list?.querySelector("[data-message-id]:last-of-type");
  const trash = document.querySelector('[aria-label="Unsend message"]');
  const send = document.querySelector('[aria-label="Send"]');
  return {
    innerHeight,
    shell: r(shell),
    list: r(list),
    composer: r(composer),
    field: r(field),
    lastMessage: r(last),
    trash: r(trash),
    send: r(send),
    gapLastToComposer: last && composer ? Math.round(composer.getBoundingClientRect().top - last.getBoundingClientRect().bottom) : null,
    gapFieldToComposerBottom: field && composer ? Math.round(composer.getBoundingClientRect().bottom - field.getBoundingClientRect().bottom) : null,
    composerPad: composer ? getComputedStyle(composer).padding : null,
    composerBorder: composer ? getComputedStyle(composer).borderTopWidth : null,
  };
};

const sizes = [
  { width: 390, height: 844, keyboard: 336 },
  { width: 320, height: 568, keyboard: 260 },
];
const openers = { direct: "See you after the mixer.", group: "Who has the extension cord?" };
const measures = [];

const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const size of sizes) {
    for (const thread of ["direct", "group"]) {
      const context = await browser.newContext({ colorScheme: "dark", viewport: { width: size.width, height: size.height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
      await signedIn(context);
      await context.addInitScript(nativeBridge);
      const page = await context.newPage();
      await mockSupabase(page, chatFixtures.extras);
      await page.goto(root + "/messages");
      await page.getByText(openers[thread]).first().click();
      const box = page.getByPlaceholder(/message/i).last();
      await box.waitFor();
      await page.waitForTimeout(700);
      await page.getByTestId("chat-message-list").evaluate((el) => { el.scrollTop = el.scrollHeight; });
      await page.waitForTimeout(300);

      const shot = async (state) => {
        const path = `${out}/${label}-${thread}-${state}-${size.width}.png`;
        await page.screenshot({ path, animations: "disabled" });
        const m = await page.evaluate(measure);
        measures.push({ label, thread, state, width: size.width, ...m, path });
        console.log(`${label} ${thread} ${state} ${size.width}`, JSON.stringify({ gapLast: m.gapLastToComposer, gapField: m.gapFieldToComposerBottom, composer: m.composer, field: m.field, last: m.lastMessage, pad: m.composerPad, border: m.composerBorder, trash: m.trash, send: m.send }));
      };

      await shot("closed");

      const own = page.locator("[data-message-id]").filter({ hasText: "That second one is the cover" }).first();
      await own.scrollIntoViewIfNeeded();
      await own.getByRole("button", { name: "Message options" }).click();
      const unsend = page.getByRole("menuitem", { name: "Unsend" });
      if (await unsend.count()) {
        await unsend.waitFor();
        await page.waitForTimeout(300);
        await shot("menu");
      }
      await page.keyboard.press("Escape");
      await page.waitForTimeout(200);
      await page.getByTestId("chat-message-list").evaluate((el) => { el.scrollTop = el.scrollHeight; });

      await box.focus();
      await page.evaluate((h) => window.__nativeKeyboard.show(h), size.keyboard);
      await page.waitForTimeout(1400);
      await page.evaluate(paintKeyboard, size.keyboard);
      await shot("keyboard");

      await box.pressSequentially("on my way", { delay: 15 });
      await page.waitForTimeout(200);
      await shot("keyboard-typed");
      await box.fill("");
      await page.waitForTimeout(150);

      // Reply bar while the keyboard is up.
      const row = page.locator("[data-message-id]").filter({ hasText: "Here are the shots" }).first();
      await row.getByRole("button", { name: "Message options" }).click();
      await page.getByRole("menuitem", { name: "Reply" }).click();
      await page.getByTestId("reply-bar").waitFor();
      await page.waitForTimeout(300);
      await shot("keyboard-reply");
      await page.getByRole("button", { name: "Cancel reply" }).click();
      await page.waitForTimeout(200);

      // Photos on the strip, keyboard still up.
      const input = page.locator('input[type="file"]');
      await input.setInputFiles([1, 2, 3].map((n) => ({ name: `photo-${n}.png`, mimeType: "image/png", buffer: png })));
      await page.waitForTimeout(500);
      await shot("keyboard-photos");

      await page.evaluate(() => document.getElementById("fake-kb")?.remove());
      await context.close();
    }
  }
} finally {
  await browser.close();
}
writeFileSync(`${out}/${label}-metrics.json`, JSON.stringify(measures, null, 1));
console.log("wrote", measures.length, "shots");
