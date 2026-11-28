// Behavior checks for the chat features with fixture data (dev server, fixture session).
// Reply: menu action, reply bar, payload, quote jump, deleted fallback.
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
  await mockSupabase(page, {
    ...extras,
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

  assert.deepEqual(errors.filter((e) => !/plugin is not implemented/.test(e)), []);
  console.log(`chat features check: OK (${passed.join(", ")})`);
} finally {
  await browser.close();
}
