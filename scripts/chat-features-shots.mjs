// Screenshots of DM, group and project threads with fixture messages, at 390 and 320.
// Needs the dev server (fixture session) on ROOT.
// Usage: LABEL=before OUT=dir [STATES=thread,menu,reply,reactions,photos,viewer,composer-photos] node scripts/chat-features-shots.mjs
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { mockSupabase, signedIn, fixtures } from "./app-audit-walk.mjs";

const root = process.env.ROOT || "http://127.0.0.1:8081";
const out = process.env.OUT || "/tmp/chat-features-shots";
const label = process.env.LABEL || "shot";
const states = (process.env.STATES || "thread").split(",");
const threads = (process.env.THREADS || "direct,group,project").split(",");
mkdirSync(out, { recursive: true });

const me = fixtures.me;
const jordan = "00000000-0000-4000-8000-0000000000b1";
const cadre = "00000000-0000-4000-8000-0000000000b2";
const kofi = "00000000-0000-4000-8000-0000000000b3";
const people = [
  { user_id: me, display_name: "Maya Torres", avatar_url: null },
  { user_id: jordan, display_name: "Jordan Reyes", avatar_url: null },
  { user_id: cadre, display_name: "Cadre Wallace", avatar_url: null },
  { user_id: kofi, display_name: "Kofi Mensah", avatar_url: null },
];
const photo = (hue) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='600' height='600'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='hsl(${hue},70%,60%)'/><stop offset='1' stop-color='hsl(${hue + 40},70%,30%)'/></linearGradient></defs><rect width='600' height='600' fill='url(#g)'/></svg>`)}`;
const at = (minute) => `2026-11-28T16:${String(minute).padStart(2, "0")}:00.000Z`;
const msg = (conversation, n, sender, content, extra = {}) => ({
  id: `00000000-0000-4000-8000-${conversation.slice(-3).padStart(4, "0")}0000${String(n).padStart(4, "0")}`,
  conversation_id: conversation, sender_id: sender, content, media_url: null, media_type: null, media_urls: null,
  reply_to_id: null, created_at: at(n), updated_at: at(n), deleted_at: null,
  shared_post_id: null, shared_story_id: null, shared_profile_id: null, shared_invite_id: null, ...extra,
});
const thread = (conversation, other, second) => {
  const rows = [
    msg(conversation, 1, other, "Are you still coming to the mixer tonight?"),
    msg(conversation, 2, me, "Yes, around 8. I'm bringing the camera so we can shoot the set."),
    msg(conversation, 3, second, "Can someone grab extra batteries on the way? The ones in the studio are dead."),
    msg(conversation, 4, me, "On it"),
    msg(conversation, 5, other, "", { content: null, media_url: photo(320), media_type: "image", media_urls: [photo(320), photo(200), photo(20), photo(120)] }),
    msg(conversation, 6, other, "Here are the shots from last week. The second one is my favorite."),
  ];
  rows.push(msg(conversation, 7, me, "That second one is the cover. Sending it to the group now.", { reply_to_id: rows[5].id }));
  rows.push(msg(conversation, 8, other, "Replying to something that was deleted", { reply_to_id: "00000000-0000-4000-8000-00000000dead" }));
  return rows;
};
const conversations = {
  "conv-cadre": thread("conv-cadre", cadre, cadre),
  "conv-crew": thread("conv-crew", kofi, jordan),
  "conv-jordan": thread("conv-jordan", jordan, jordan),
};
const reactionRows = (conversation) => {
  const rows = conversations[conversation];
  return [
    { id: `r1-${conversation}`, message_id: rows[1].id, conversation_id: conversation, user_id: cadre, emoji: "❤️", created_at: at(3) },
    { id: `r2-${conversation}`, message_id: rows[1].id, conversation_id: conversation, user_id: jordan, emoji: "❤️", created_at: at(3) },
    { id: `r3-${conversation}`, message_id: rows[1].id, conversation_id: conversation, user_id: kofi, emoji: "🔥", created_at: at(3) },
    { id: `r4-${conversation}`, message_id: rows[5].id, conversation_id: conversation, user_id: me, emoji: "😂", created_at: at(7) },
  ];
};
const pick = (url) => (url.searchParams.get("conversation_id") || "").replace(/^eq\./, "");
const extras = {
  message_reactions: async (req, url) => ({ body: req.method() === "GET" ? reactionRows(pick(url)).filter(() => true) : [] }),
  message_read_receipts: async () => ({ body: [] }),
  creative_trip_for_chat: async () => ({ body: "null" }),
  profiles_public: async () => ({ body: people }),
  messages: async (req, url) => {
    if (req.method() !== "GET") return { body: [] };
    return { body: conversations[pick(url)] ?? [] };
  },
};

export const chatFixtures = { me, cadre, jordan, kofi, conversations, extras };

const sizes = [{ width: 390, height: 844 }, { width: 320, height: 568 }];
async function main() {
const openers = { direct: "See you after the mixer.", group: "Who has the extension cord?", project: "Call sheet is in the project chat." };
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const size of sizes) {
    for (const name of threads) {
      const context = await browser.newContext({ colorScheme: "dark", viewport: size, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
      await signedIn(context);
      const page = await context.newPage();
      await mockSupabase(page, extras);
      await page.goto(root + "/messages");
      await page.getByText(openers[name]).first().click();
      await page.getByPlaceholder(/message/i).last().waitFor();
      await page.waitForTimeout(900);
      // Fold the project panel so the messages show; the panel is covered by its own shots.
      if (name === "project") { await page.getByRole("button", { name: /Project Command Center/ }).click(); await page.waitForTimeout(400); }
      const list = page.getByTestId("chat-message-list");
      const shot = async (state) => page.screenshot({ path: `${out}/${label}-${state}-${name}-${size.width}.png`, animations: "disabled" });
      for (const state of states) {
        if (state === "thread") {
          await list.evaluate((el) => { el.scrollTop = el.scrollHeight; });
          await page.waitForTimeout(300);
          await shot("thread");
        }
        if (state === "photos") {
          const grid = page.getByTestId("message-photo-grid").first();
          // Builds before multi-photo show only the first photo.
          const target = (await grid.count()) ? grid : page.getByTestId("chat-message-list").locator('img[src^="data:image/svg"]').first();
          await target.scrollIntoViewIfNeeded();
          await page.waitForTimeout(300);
          await shot("photos");
        }
        if (state === "menu" || state === "reply") {
          const row = page.locator("[data-message-id]").filter({ hasText: "Here are the shots" }).first();
          await row.scrollIntoViewIfNeeded();
          await row.getByRole("button", { name: "Message options" }).click();
          await page.getByRole("menuitem", { name: "Reply" }).waitFor();
          await page.waitForTimeout(300);
          if (state === "menu") await shot("menu");
          if (state === "reply") {
            await page.getByRole("menuitem", { name: "Reply" }).click();
            await page.getByTestId("reply-bar").waitFor();
            await page.waitForTimeout(300);
            await shot("reply-bar");
            await page.getByRole("button", { name: "Cancel reply" }).click();
          }
          for (let i = 0; i < 2 && (await page.getByRole("menu").count()); i++) await page.keyboard.press("Escape");
        }
        if (state === "reactions") {
          await page.locator("[data-message-id]").filter({ hasText: "Yes, around 8." }).first().scrollIntoViewIfNeeded();
          await page.waitForTimeout(300);
          await shot("reactions");
          // Long-press a bubble: the options menu opens with the picker.
          const bubble = page.locator("[data-message-id]").filter({ hasText: "Here are the shots" }).first().getByTestId("message-bubble");
          await bubble.scrollIntoViewIfNeeded();
          const box = await bubble.boundingBox();
          await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
          await page.mouse.down();
          await page.waitForTimeout(650);
          await page.mouse.up();
          await page.getByTestId("reaction-picker").waitFor();
          await page.waitForTimeout(300);
          await shot("reaction-picker");
          for (let i = 0; i < 2 && (await page.getByRole("menu").count()); i++) await page.keyboard.press("Escape");
        }
        if (state === "viewer") {
          const grid = page.getByTestId("message-photo-grid").first();
          await grid.scrollIntoViewIfNeeded();
          await grid.getByRole("button").nth(1).click();
          await page.getByTestId("photo-viewer-count").waitFor();
          await page.waitForTimeout(400);
          await shot("viewer");
          await page.getByRole("button", { name: "Close photo" }).click();
          await page.waitForTimeout(300);
        }
        if (state === "composer-photos") {
          const input = page.locator('input[type="file"]');
          const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
          const many = (await input.getAttribute("multiple")) !== null;
          await input.setInputFiles((many ? [1, 2, 3] : [1]).map((n) => ({ name: `photo-${n}.png`, mimeType: "image/png", buffer: png })));
          await page.waitForTimeout(500);
          await shot("composer-photos");
        }
      }
      await context.close();
    }
  }
} finally {
  await browser.close();
}
console.log(`shots: ${label} ${states} -> ${out}`);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
