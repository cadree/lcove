import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { escapeLike, retractFlaggedImage, type FlaggedImageDb } from "./nsfwRetract.ts";

type Call = { op: string; table: string; column?: string; pattern?: string; values?: unknown; id?: string };

function fakeDb(rows: Record<string, Array<Record<string, unknown>>>): { client: FlaggedImageDb; calls: Call[] } {
  const calls: Call[] = [];
  const client: FlaggedImageDb = {
    from(table) {
      return {
        delete: () => ({
          ilike: (column, pattern) => ({
            select: async () => {
              calls.push({ op: "delete", table, column, pattern });
              const matched = (rows[table] ?? []).filter((row) => String(row[column] ?? "").includes("user/photo.jpg"));
              rows[table] = (rows[table] ?? []).filter((row) => !matched.includes(row));
              return { data: matched.map((row) => ({ id: String(row.id) })), error: null };
            },
            eq: async () => ({ data: [], error: null }),
          }),
          eq: async (column, id) => {
            calls.push({ op: "delete-row", table, column, id });
            const before = rows[table] ?? [];
            rows[table] = before.filter((row) => String(row[column]) !== id);
            return { data: before.length === rows[table].length ? [] : [{ id }], error: null };
          },
        }),
        update: (values) => ({
          ilike: (column, pattern) => ({
            select: async () => {
              calls.push({ op: "clear", table, column, pattern, values });
              const matched = (rows[table] ?? []).filter((row) => String(row[column] ?? "").includes("user/photo.jpg"));
              for (const row of matched) row[column] = null;
              return { data: matched.map((row) => ({ id: String(row.id) })), error: null };
            },
            eq: async () => ({ data: [], error: null }),
          }),
          eq: async (column, id) => {
            calls.push({ op: "update", table, column, id, values });
            const row = (rows[table] ?? []).find((item) => String(item[column]) === id);
            if (row) Object.assign(row, values);
            return { data: row ? [{ id }] : [], error: null };
          },
        }),
        select: () => ({
          contains: async (column, value) => {
            calls.push({ op: "contains", table, column, values: value });
            const matched = (rows[table] ?? []).filter((row) => {
              const list = row[column];
              const urlOf = (entry: unknown) => (entry && typeof entry === "object" ? (entry as { url?: unknown }).url : entry);
              return Array.isArray(list) && list.some((entry) => String(urlOf(entry)).includes("user/photo.jpg"));
            });
            return { data: matched, error: null };
          },
        }),
      };
    },
  };
  return { client, calls };
}

describe("retractFlaggedImage", () => {
  it("escapes like wildcards in the storage path", () => {
    assert.equal(escapeLike("user_1/100%.jpg"), "user\\_1/100\\%.jpg");
  });

  it("deletes a post, clears an avatar, and strips a store gallery", async () => {
    const rows = {
      posts: [{ id: "post-1", media_url: "https://cdn.test/media/user/photo.jpg" }],
      profiles: [{ id: "user-1", avatar_url: "https://cdn.test/media/user/photo.jpg" }],
      store_items: [{ id: "item-1", images: ["https://cdn.test/media/user/photo.jpg", "https://cdn.test/other.jpg"] }],
    };
    const { client, calls } = fakeDb(rows);
    const cleared = await retractFlaggedImage(
      client,
      "https://cdn.test/media/user/photo.jpg",
      "user/photo.jpg",
      [0],
      0,
    );
    assert.equal(cleared, 3);
    assert.equal(rows.posts.length, 0);
    assert.equal(rows.profiles[0].avatar_url, null);
    assert.deepEqual(rows.store_items[0].images, ["https://cdn.test/other.jpg"]);
    assert.equal(calls.some((call) => call.op === "delete" && call.table === "posts"), true);
    assert.match(String(calls.find((call) => call.table === "posts")?.pattern), /user\/photo\.jpg/);
  });

  it("deletes a chat message when any of its photos is flagged", async () => {
    const rows: Record<string, Array<Record<string, unknown>>> = {
      messages: [
        { id: "m-first", media_url: "https://cdn.test/media/user/photo.jpg", media_urls: ["https://cdn.test/media/user/photo.jpg", "https://cdn.test/a.jpg"] },
        { id: "m-third", media_url: "https://cdn.test/a.jpg", media_urls: ["https://cdn.test/a.jpg", "https://cdn.test/b.jpg", "https://cdn.test/media/user/photo.jpg"] },
        { id: "m-clean", media_url: "https://cdn.test/a.jpg", media_urls: ["https://cdn.test/a.jpg", "https://cdn.test/b.jpg"] },
      ],
    };
    const { client, calls } = fakeDb(rows);
    const cleared = await retractFlaggedImage(client, "https://cdn.test/media/user/photo.jpg", "user/photo.jpg", [0], 0);
    assert.equal(cleared, 2);
    assert.deepEqual(rows.messages.map((row) => row.id), ["m-clean"]);
    assert.equal(calls.some((call) => call.op === "delete-row" && call.table === "messages" && call.id === "m-third"), true);
    assert.equal(calls.some((call) => call.op === "update" && call.table === "messages"), false);
  });

  it("deletes a multi-photo post when a later photo is flagged", async () => {
    const item = (url: string) => ({ url, type: "photo", focus_x: 50, focus_y: 50, fit: "cover" });
    const rows: Record<string, Array<Record<string, unknown>>> = {
      posts: [
        { id: "p-collage", media_url: "https://cdn.test/a.jpg", media_items: [item("https://cdn.test/a.jpg"), item("https://cdn.test/media/user/photo.jpg")] },
        { id: "p-clean", media_url: "https://cdn.test/a.jpg", media_items: [item("https://cdn.test/a.jpg"), item("https://cdn.test/b.jpg")] },
      ],
    };
    const { client, calls } = fakeDb(rows);
    const cleared = await retractFlaggedImage(client, "https://cdn.test/media/user/photo.jpg", "user/photo.jpg", [0], 0);
    assert.equal(cleared, 1);
    assert.deepEqual(rows.posts.map((row) => row.id), ["p-clean"]);
    const lookup = calls.find((call) => call.op === "contains" && call.table === "posts");
    assert.deepEqual(lookup?.values, [{ url: "https://cdn.test/media/user/photo.jpg" }]);
  });

  it("keeps looking when the post is inserted after the upload returns", async () => {
    const rows: Record<string, Array<Record<string, unknown>>> = { posts: [] };
    const { client } = fakeDb(rows);
    const pending = retractFlaggedImage(client, "https://cdn.test/media/user/photo.jpg", "user/photo.jpg", [0, 20], 0);
    setTimeout(() => {
      rows.posts.push({ id: "post-2", media_url: "https://cdn.test/media/user/photo.jpg" });
    }, 10);
    const cleared = await pending;
    assert.equal(cleared, 1);
    assert.equal(rows.posts.length, 0);
  });
});
