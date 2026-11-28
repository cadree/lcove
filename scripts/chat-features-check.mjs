// Behavior checks for the chat features with fixture data (dev server, fixture session).
// Reply: menu action, reply bar, payload, quote jump, deleted fallback.
// Reactions: chips with counts, tap to toggle, long-press picker, payloads.
// Usage: node scripts/chat-features-check.mjs   (CHECKS=reply,reactions,photos)
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mockSupabase, signedIn } from "./app-audit-walk.mjs";
import { chatFixtures } from "./chat-features-shots.mjs";

const root = process.env.ROOT || "http://127.0.0.1:8081";
const checks = (process.env.CHECKS || "reply").split(",");
const { conversations, extras } = chatFixtures;
const direct = conversations["conv-cadre"];

const browser = await chromium.launch({ channel: "chrome" });
const passed = [];
try {
  const context = await browser.newContext({ colorScheme: "dark", viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await signedIn(context);
  const page = await context.newPage();
  const posted = [];
  const reactionCalls = [];
  await mockSupabase(page, {
    ...extras,
    message_reactions: async (req, url) => {
      if (req.method() !== "GET") {
        reactionCalls.push({ method: req.method(), url: url.search, body: req.postData() ? JSON.parse(req.postData()) : null });
        return { body: [] };
      }
      return extras.message_reactions(req, url);
    },
    messages: async (req, url) => {
      if (req.method() === "POST") {
        const body = JSON.parse(req.postData() || "{}");
        posted.push(body);
        return { body: [{ id: "00000000-0000-4000-8000-00000000aaaa", created_at: new Date().toISOString(), ...body }] };
      }
      return extras.messages(req, url);
    },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(root + "/messages");
  await page.getByText("See you after the mixer.").first().click();
  await page.getByPlaceholder(/message/i).last().waitFor();
  await page.waitForTimeout(800);
  const row = (text) => page.locator("[data-message-id]").filter({ hasText: text }).first();

  if (checks.includes("reply")) {
    // Deleted or unknown original shows the fallback.
    await assert.doesNotReject(row("Replying to something that was deleted").getByText("Original message unavailable").waitFor({ timeout: 3000 }));
    // Quote jump: scroll away, tap the quote, the original comes into view and is marked.
    await page.getByTestId("chat-message-list").evaluate((el) => { el.scrollTop = 0; });
    const reply = row("That second one is the cover");
    await reply.scrollIntoViewIfNeeded();
    await page.getByTestId("chat-message-list").evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await reply.getByTestId("reply-quote").click();
    await page.waitForTimeout(700);
    const original = page.locator(`[data-message-id="${direct[5].id}"]`);
    assert.match(await original.getAttribute("class"), /bg-primary\/15/);
    const box = await original.boundingBox();
    assert.ok(box && box.y > 60 && box.y + box.height < 780, `original in view: ${JSON.stringify(box)}`);
    // Menu: Reply opens the bar, sending carries reply_to_id, the bar clears.
    await row("Are you still coming").getByRole("button", { name: "Message options" }).click();
    await page.getByRole("menuitem", { name: "Reply" }).click();
    const bar = page.getByTestId("reply-bar");
    await bar.waitFor();
    assert.match(await bar.innerText(), /Replying to Cadre Wallace[\s\S]*Are you still coming/);
    await page.getByPlaceholder(/message/i).last().fill("Yes, see you there");
    await page.getByPlaceholder(/message/i).last().press("Enter");
    await page.waitForTimeout(800);
    const sent = posted.at(-1);
    assert.equal(sent?.reply_to_id, direct[0].id);
    assert.equal(sent?.content, "Yes, see you there");
    assert.equal(await bar.count(), 0);
    // Cancel: the bar goes away and a plain message has no reply_to_id.
    await row("On it").getByRole("button", { name: "Message options" }).click();
    await page.getByRole("menuitem", { name: "Reply" }).click();
    await page.getByRole("button", { name: "Cancel reply" }).click();
    await page.getByPlaceholder(/message/i).last().fill("plain");
    await page.getByPlaceholder(/message/i).last().press("Enter");
    await page.waitForTimeout(800);
    assert.equal("reply_to_id" in posted.at(-1), false);
    passed.push("reply");
  }

  if (checks.includes("reactions")) {
    const yes = row("Yes, around 8.");
    await yes.scrollIntoViewIfNeeded();
    const chips = yes.getByTestId("reaction-chips").getByRole("button");
    assert.deepEqual(await chips.evaluateAll((els) => els.map((el) => [el.textContent, el.getAttribute("aria-pressed"), el.getAttribute("aria-label")])), [
      ["❤️2", "false", "Love, 2. Tap to add yours"],
      ["🔥1", "false", "Fire, 1. Tap to add yours"],
    ]);
    // Tap someone else's chip: adds mine (optimistic count, then the insert).
    await chips.first().click();
    await page.waitForTimeout(500);
    const add = reactionCalls.find((c) => c.method === "POST");
    assert.equal(add?.body?.emoji, "❤️");
    assert.equal(add?.body?.message_id, direct[1].id);
    assert.equal("conversation_id" in (add?.body ?? {}), false);
    // My own chip: tapping removes it by id.
    const shots = row("Here are the shots");
    const mine = shots.getByTestId("reaction-chips").getByRole("button");
    assert.equal(await mine.first().getAttribute("aria-pressed"), "true");
    await mine.first().click();
    await page.waitForTimeout(500);
    const removed = reactionCalls.find((c) => c.method === "DELETE");
    assert.equal(removed?.url, `?message_id=eq.${direct[5].id}&user_id=eq.${chatFixtures.me}&emoji=eq.${encodeURIComponent("😂")}`);
    // Long-press the bubble: the picker opens; picking an emoji inserts it.
    const bubble = row("Are you still coming").getByTestId("message-bubble");
    await bubble.scrollIntoViewIfNeeded();
    const box = await bubble.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(650);
    const item = await page.getByRole("menuitem", { name: "Reply" }).boundingBox();
    // Release over "Reply" (where a finger can end up when the menu opens under it).
    await page.mouse.move(item.x + item.width / 2, item.y + item.height / 2);
    await page.mouse.up();
    const picker = page.getByTestId("reaction-picker");
    await picker.waitFor({ timeout: 3000 });
    // Lifting the finger over the new menu picks nothing.
    await page.waitForTimeout(500);
    assert.equal(await page.getByTestId("reply-bar").count(), 0);
    assert.equal(reactionCalls.filter((c) => c.method === "POST").length, 1);
    assert.equal(await picker.count(), 1);
    assert.equal(await picker.getByRole("menuitem").count(), 6);
    await page.getByRole("menuitem", { name: "React with Wow" }).click();
    await page.waitForTimeout(500);
    const wow = reactionCalls.filter((c) => c.method === "POST").at(-1);
    assert.equal(wow?.body?.emoji, "😮");
    assert.equal(wow?.body?.message_id, direct[0].id);
    assert.equal(await page.getByRole("menu").count(), 0);
    // A quick tap is not a long-press.
    await bubble.click();
    await page.waitForTimeout(600);
    assert.equal(await picker.count(), 0);
    passed.push("reactions");
  }

  assert.deepEqual(errors.filter((e) => !/plugin is not implemented/.test(e)), []);
  console.log(`chat features check: OK (${passed.join(", ")})`);
} finally {
  await browser.close();
}
