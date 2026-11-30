// posts.media_items on a throwaway Postgres (PGlite) with prod's posts shape
// and owner policies: legacy rows untouched, list shape and first-item mirror
// enforced, owner-only reorder, re-applying, and the rollback.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const MIGRATION = "supabase/migrations/20261130140000_post_media_items.sql";
const ROLLBACK = "supabase/rollbacks/20261130140000_post_media_items.down.sql";

const db = new PGlite();
await db.exec(`
 CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
 CREATE SCHEMA auth;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 GRANT USAGE ON SCHEMA public, auth TO anon, authenticated;
 GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated;
 CREATE TABLE public.posts (
   id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
   user_id uuid NOT NULL,
   content text,
   media_url text,
   media_type text CHECK (media_type IN ('photo', 'video', 'text')),
   thumbnail_url text,
   post_type text NOT NULL DEFAULT 'regular',
   created_at timestamptz NOT NULL DEFAULT now());
 ALTER TABLE public.posts ENABLE ROW LEVEL SECURITY;
 CREATE POLICY "Anyone can view posts" ON public.posts FOR SELECT USING (true);
 CREATE POLICY "Users can create own posts" ON public.posts FOR INSERT WITH CHECK (auth.uid() = user_id);
 CREATE POLICY "Users can update own posts" ON public.posts FOR UPDATE USING (auth.uid() = user_id);
 GRANT SELECT, INSERT, UPDATE, DELETE ON public.posts TO authenticated;
 -- Same default as ether-prod (20261018211500): new public functions are not executable by members.
 ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
`);

const ME = "00000000-0000-4000-8000-000000000001";
const PEER = "00000000-0000-4000-8000-000000000002";
let checks = 0;
const ok = (label) => console.log(`ok ${++checks} - ${label}`);
const q = async (sql, args = []) => (await db.query(sql, args)).rows;
const as = async (uid) => {
  await db.exec("RESET ROLE");
  await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [uid]);
  await db.exec("SET ROLE authenticated");
};
const root = () => db.exec("RESET ROLE");

// A legacy post that exists before the migration.
const legacy = (await q("INSERT INTO public.posts(user_id, media_url, media_type) VALUES($1,'https://cdn.test/old.jpg','photo') RETURNING id", [ME]))[0].id;

const migration = await readFile(MIGRATION, "utf8");
await db.exec(migration);
await db.exec(migration);
ok("migration applies twice over existing posts");

const kept = (await q("SELECT media_url, media_type, media_items FROM public.posts WHERE id=$1", [legacy]))[0];
assert.deepEqual(kept, { media_url: "https://cdn.test/old.jpg", media_type: "photo", media_items: null });
ok("legacy single-photo post is unchanged, with no list");

const item = (url, type = "photo", extra = {}) => ({ url, type, thumbnail_url: null, focus_x: 50, focus_y: 50, fit: "cover", ...extra });
const list = [
  item("https://cdn.test/a.jpg", "photo", { focus_y: 20 }),
  item("https://cdn.test/b.mp4", "video", { thumbnail_url: "https://cdn.test/b.jpg" }),
  item("https://cdn.test/c.jpg", "photo", { fit: "contain", focus_x: 12.5 }),
];
const insert = (items, mediaUrl = items?.[0]?.url ?? null, mediaType = items?.[0]?.type ?? "text", uid = ME) =>
  q("INSERT INTO public.posts(user_id, media_url, media_type, media_items) VALUES($1,$2,$3,$4::jsonb) RETURNING id", [uid, mediaUrl, mediaType, items === null ? null : JSON.stringify(items)]);

await as(ME);
await q("INSERT INTO public.posts(user_id, content, media_type) VALUES($1,'just words','text')", [ME]);
await q("INSERT INTO public.posts(user_id, media_url, media_type) VALUES($1,'https://cdn.test/single.jpg','photo')", [ME]);
ok("members can still write plain text and single-photo posts (the check is executable)");
const collage = (await insert(list))[0].id;
ok("member posts three mixed items with focus and fit");

const reject = async (items, label, mediaUrl, mediaType) => {
  await assert.rejects(insert(items, mediaUrl, mediaType), /posts_media_items_shape/);
  ok(label);
};
await reject(list, "first item must match media_url", "https://cdn.test/b.mp4", "photo");
await reject(list, "first item must match media_type", "https://cdn.test/a.jpg", "video");
await reject([], "an empty list is refused (store NULL instead)", null, "text");
await reject(Array.from({ length: 11 }, (_, i) => item(`https://cdn.test/${i}.jpg`)), "more than 10 items is refused");
await reject([item("javascript:alert(1)")], "a non-https url is refused");
await reject([item("https://cdn.test/a.jpg", "audio")], "a type other than photo or video is refused");
await reject([item("https://cdn.test/a.jpg", "photo", { focus_x: 101 })], "focus above 100 is refused");
await reject([item("https://cdn.test/a.jpg", "photo", { focus_y: -1 })], "focus below 0 is refused");
await reject([item("https://cdn.test/a.jpg", "photo", { focus_x: "50" })], "a focus that is not a number is refused");
await reject([item("https://cdn.test/a.jpg", "photo", { fit: "stretch" })], "an unknown fit is refused");
await reject([item("https://cdn.test/a.jpg", "photo", { owner: PEER })], "unknown keys are refused");
await reject([item("https://cdn.test/a.jpg", "photo", { thumbnail_url: "http://x.test/a.jpg" })], "a non-https cover is refused");
await assert.rejects(
  q("INSERT INTO public.posts(user_id, media_url, media_type, media_items) VALUES($1,'https://cdn.test/a.jpg','photo','{\"url\":\"https://cdn.test/a.jpg\"}'::jsonb)", [ME]),
  /posts_media_items_shape/,
);
ok("an object instead of a list is refused");

// Owner reorders after posting: the video leads, media_url and the cover follow.
const reordered = [list[1], list[0], list[2]];
await q("UPDATE public.posts SET media_items=$2::jsonb, media_url=$3, media_type='video', thumbnail_url=$4 WHERE id=$1",
  [collage, JSON.stringify(reordered), reordered[0].url, reordered[0].thumbnail_url]);
const after = (await q("SELECT media_url, media_type, thumbnail_url, media_items FROM public.posts WHERE id=$1", [collage]))[0];
assert.equal(after.media_url, "https://cdn.test/b.mp4");
assert.equal(after.thumbnail_url, "https://cdn.test/b.jpg");
assert.deepEqual(after.media_items.map((entry) => entry.url), ["https://cdn.test/b.mp4", "https://cdn.test/a.jpg", "https://cdn.test/c.jpg"]);
assert.equal(after.media_items[2].focus_x, 12.5);
ok("owner reorders after posting and the first item is mirrored");

await assert.rejects(
  q("UPDATE public.posts SET media_items=$2::jsonb WHERE id=$1", [collage, JSON.stringify(list)]),
  /posts_media_items_shape/,
);
ok("a reorder that forgets to move media_url is refused");

// Framing a legacy single photo after posting.
await q("UPDATE public.posts SET media_items=$2::jsonb WHERE id=$1", [legacy, JSON.stringify([item("https://cdn.test/old.jpg", "photo", { fit: "contain" })])]);
assert.equal((await q("SELECT media_items->0->>'fit' AS fit FROM public.posts WHERE id=$1", [legacy]))[0].fit, "contain");
ok("owner switches an old photo to show the whole picture");

await as(PEER);
const touched = await q("UPDATE public.posts SET media_items=NULL WHERE id=$1 RETURNING id", [collage]);
assert.equal(touched.length, 0);
await assert.rejects(insert(list, undefined, undefined, ME), /row-level security/);
ok("another member cannot reorder or post as the owner");

await root();
const rollback = await readFile(ROLLBACK, "utf8");
await db.exec(rollback);
await db.exec(rollback);
const cols = await q("SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='posts' AND column_name='media_items'");
assert.equal(cols.length, 0);
const survivors = await q("SELECT media_url FROM public.posts ORDER BY created_at");
assert.deepEqual(survivors.map((row) => row.media_url), ["https://cdn.test/old.jpg", null, "https://cdn.test/single.jpg", "https://cdn.test/b.mp4"]);
ok("rollback runs twice and every post keeps its first item");

await db.exec(migration);
ok("migration re-applies after rollback");
console.log(`# ${checks} checks passed`);
