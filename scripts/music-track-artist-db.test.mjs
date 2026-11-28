// Per-song artist_name on exclusive_tracks: length check, null default,
// owner-only writes (existing RLS), idempotent apply, and rollback.
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";

const db = new PGlite();
await db.exec(`
 CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
 CREATE SCHEMA auth;
 CREATE TABLE auth.users(id uuid PRIMARY KEY);
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 GRANT USAGE ON SCHEMA public,auth TO anon,authenticated;
 GRANT EXECUTE ON FUNCTION auth.uid() TO anon,authenticated;
 CREATE TABLE public.profiles(user_id uuid PRIMARY KEY);
 CREATE TABLE public.exclusive_tracks (
   id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
   artist_user_id uuid NOT NULL REFERENCES public.profiles(user_id),
   title text NOT NULL,
   is_published boolean NOT NULL DEFAULT false
 );
 ALTER TABLE public.exclusive_tracks ENABLE ROW LEVEL SECURITY;
 CREATE POLICY "Anyone can view published exclusive tracks"
   ON public.exclusive_tracks FOR SELECT USING (is_published = true);
 CREATE POLICY "Artists can view their own tracks"
   ON public.exclusive_tracks FOR SELECT TO authenticated USING (artist_user_id = auth.uid());
 CREATE POLICY "Artists can insert their own tracks"
   ON public.exclusive_tracks FOR INSERT TO authenticated WITH CHECK (artist_user_id = auth.uid());
 CREATE POLICY "Artists can update their own tracks"
   ON public.exclusive_tracks FOR UPDATE TO authenticated
   USING (artist_user_id = auth.uid()) WITH CHECK (artist_user_id = auth.uid());
 CREATE POLICY "Artists can delete their own tracks"
   ON public.exclusive_tracks FOR DELETE TO authenticated USING (artist_user_id = auth.uid());
 GRANT SELECT ON public.exclusive_tracks TO anon;
 GRANT SELECT, INSERT, UPDATE, DELETE ON public.exclusive_tracks TO authenticated;
`);

const migration = await readFile("supabase/migrations/20261128200000_track_artist_name.sql", "utf8");
const rollback = await readFile("supabase/rollbacks/20261128200000_track_artist_name.down.sql", "utf8");
await db.exec(migration);
await db.exec(migration);

const A = "00000000-0000-0000-0000-00000000000a";
const B = "00000000-0000-0000-0000-00000000000b";
for (const id of [A, B]) {
  await db.query("INSERT INTO auth.users VALUES($1)", [id]);
  await db.query("INSERT INTO public.profiles VALUES($1)", [id]);
}

let checks = 0;
const ok = (label) => console.log(`ok ${++checks} - ${label}`);
async function as(role, id = "") {
  await db.exec("RESET ROLE");
  await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [id]);
  await db.exec(`SET ROLE ${role}`);
}
const fails = async (fn) => {
  try { await fn(); } catch { return true; }
  return false;
};

await db.exec("RESET ROLE");
const col = await db.query("SELECT column_default, is_nullable FROM information_schema.columns WHERE table_schema='public' AND table_name='exclusive_tracks' AND column_name='artist_name'");
assert.equal(col.rows.length, 1);
assert.equal(col.rows[0].is_nullable, "YES");
ok("artist_name is a nullable column");

const inserted = await db.query("INSERT INTO public.exclusive_tracks(artist_user_id, title, is_published) VALUES($1,'Alone',true) RETURNING id, artist_name", [A]);
assert.equal(inserted.rows[0].artist_name, null);
ok("new songs start with no per-song credit");

assert.equal(await fails(() => db.query("UPDATE public.exclusive_tracks SET artist_name='' WHERE artist_user_id=$1", [A])), true);
ok("empty artist names are rejected");
assert.equal(await fails(() => db.query("UPDATE public.exclusive_tracks SET artist_name=$2 WHERE artist_user_id=$1", [A, "x".repeat(121)])), true);
ok("artist names longer than 120 characters are rejected");

const named = await db.query("UPDATE public.exclusive_tracks SET artist_name='  Nova  ' WHERE artist_user_id=$1 RETURNING artist_name", [A]);
assert.equal(named.rows[0].artist_name, "  Nova  ");
ok("a per-song credit can be saved");

const cleared = await db.query("UPDATE public.exclusive_tracks SET artist_name=NULL WHERE artist_user_id=$1 RETURNING artist_name", [A]);
assert.equal(cleared.rows[0].artist_name, null);
ok("the credit can be cleared back to the page-name fallback");

await as("authenticated", A);
await db.query("UPDATE public.exclusive_tracks SET artist_name='Nova' WHERE artist_user_id=$1", [A]);
ok("the owner can set a credit on their song");

await as("authenticated", B);
const other = await db.query("UPDATE public.exclusive_tracks SET artist_name='Intruder' WHERE artist_user_id=$1", [A]);
assert.equal(other.affectedRows ?? 0, 0);
ok("another member cannot change the owner's credit");

await as("anon");
assert.equal(await fails(() => db.query("UPDATE public.exclusive_tracks SET artist_name='Anon' WHERE artist_user_id=$1", [A])), true);
ok("signed-out visitors cannot write");

await as("authenticated", B);
const seen = await db.query("SELECT artist_name FROM public.exclusive_tracks WHERE is_published=true");
assert.equal(seen.rows[0].artist_name, "Nova");
ok("visitors still read the published credit");

await db.exec("RESET ROLE");
await db.exec(rollback);
const gone = await db.query("SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='exclusive_tracks' AND column_name='artist_name'");
assert.equal(gone.rows.length, 0);
ok("rollback drops the column");
await db.exec(migration);
const back = await db.query("SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='exclusive_tracks' AND column_name='artist_name'");
assert.equal(back.rows.length, 1);
ok("the migration can be applied again after rollback");

await db.close();
console.log(`# ${checks} checks passed`);
