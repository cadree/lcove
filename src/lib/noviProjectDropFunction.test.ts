
import assert from "node:assert/strict";
import test from "node:test";
import { createProjectDropHandler } from "../../supabase/functions/novi-parse-project/handler.mjs";

type Options = {
  keys?: Record<string, string>;
  fetcher?: (url: string, init: RequestInit) => Promise<Response>;
};
function setup({ keys = {}, fetcher = async () => { throw new Error("unexpected fetch"); } }: Options = {}) {
  return createProjectDropHandler({
    authenticate: async (token: string) => token === "valid-user" ? "user-1" : null,
    env: (name: string) => keys[name],
    fetcher,
    timeoutMs: 20,
  }) as (req: Request) => Promise<Response>;
}
function request(body: unknown = { rawText: "River film\nBudget: $600", links: [], attachmentNames: [] }, token = "valid-user") {
  return new Request("https://example.com/novi-parse-project", {
    method: "POST",
    headers: token ? { Authorization: "Bearer " + token, "Content-Type": "application/json" } : {},
    body: JSON.stringify(body),
  });
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

test("requires a valid user and rejects invalid requests", async () => {
  const h = setup();
  assert.equal((await h(request(undefined, ""))).status, 401);
  assert.equal((await h(request(undefined, "anon"))).status, 401);
  assert.equal((await h(request({ rawText: "" }))).status, 400);
  assert.equal((await h(request({ rawText: "x".repeat(12001) }))).status, 400);
  assert.equal((await h(request({ rawText: "x", images: ["not-an-image"] }))).status, 400);
  assert.equal((await h(new Request("https://example.com", { method: "OPTIONS" }))).status, 204);
  assert.equal((await h(new Request("https://example.com", { method: "GET" }))).status, 405);
});

test("returns a local draft when no AI key is configured", async () => {
  const response = await setup()(request());
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.equal(data.source, "fallback");
  assert.equal(data.draft.title, "River film");
  assert.equal(data.draft.total_budget, 600);
});

test("uses Gemini structured output and sanitizes its draft", async () => {
  let called = false;
  const h = setup({
    keys: { GEMINI_API_KEY: "test-gemini" },
    fetcher: async (url, init) => {
      called = true;
      assert.match(url, /generativelanguage\.googleapis\.com/);
      const body = JSON.parse(String(init.body));
      assert.equal(body.generationConfig.responseMimeType, "application/json");
      assert.ok(body.generationConfig.responseJsonSchema);
      return json({ candidates: [{ content: { parts: [{ text: JSON.stringify({
        title: "River film draft", project_type: "paid", total_budget: 600,
        links: [{ url: "javascript:alert(1)" }], creator_id: "other",
      }) }] } }] });
    },
  });
  const data = await (await h(request())).json();
  assert.equal(called, true);
  assert.equal(data.source, "ai");
  assert.equal(data.provider, "gemini");
  assert.equal(data.draft.title, "River film draft");
  assert.deepEqual(data.draft.links, []);
  assert.equal("creator_id" in data.draft, false);
});

test("tries Groq after Gemini is rate limited", async () => {
  const calls: string[] = [];
  const h = setup({
    keys: { GEMINI_API_KEY: "test-gemini", GROQ_API_KEY: "test-groq" },
    fetcher: async (url) => {
      calls.push(url);
      if (url.includes("googleapis")) return json({}, 429);
      return json({ choices: [{ message: { content: '{"title":"Groq draft"}' } }] });
    },
  });
  const data = await (await h(request())).json();
  assert.equal(calls.length, 2);
  assert.equal(data.provider, "groq");
  assert.equal(data.draft.title, "Groq draft");
});

test("falls back on provider errors, invalid output, and timeouts", async () => {
  const fetchers = [
    async () => json({}, 500),
    async () => json({ candidates: [{ content: { parts: [{ text: "invalid" }] } }] }),
    async () => { throw new Error("network"); },
    async (_url: string, init: RequestInit) => new Promise<Response>((_, reject) => {
      init.signal?.addEventListener("abort", () => reject(new Error("aborted")));
    }),
  ];
  for (const fetcher of fetchers) {
    const data = await (await setup({ keys: { GEMINI_API_KEY: "test" }, fetcher })(request())).json();
    assert.equal(data.source, "fallback");
    assert.equal(data.draft.title, "River film");
  }
});
