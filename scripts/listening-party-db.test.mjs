// Listening parties on a throwaway Postgres (PGlite): who can create, who is a
// guest, who can read a song path and when, what the party view shows, and
// that the rollback removes everything. Run: npm run test:party-db
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";

const PHASES = (process.env.PARTY_PHASES ?? "a,b,c").split(",");
const db = new PGlite();
await db.exec(`
 CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
 CREATE SCHEMA auth;
 CREATE TABLE auth.users(id uuid PRIMARY KEY, email text);
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 GRANT USAGE ON SCHEMA public,auth TO anon,authenticated,service_role;
 GRANT EXECUTE ON FUNCTION auth.uid() TO anon,authenticated;
 CREATE TABLE public.approved(user_id uuid PRIMARY KEY);
 CREATE FUNCTION public.ether_member_approved() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT EXISTS(SELECT 1 FROM public.approved WHERE user_id=auth.uid()) $$;
 CREATE TABLE public.user_blocks(blocker_id uuid, blocked_id uuid);
 CREATE FUNCTION public.has_blocked(blocker uuid, blocked uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='public' AS $$ SELECT EXISTS(SELECT 1 FROM public.user_blocks WHERE blocker_id=blocker AND blocked_id=blocked) $$;
 CREATE TABLE public.profiles_public(user_id uuid PRIMARY KEY, display_name text, avatar_url text);
 CREATE TABLE public.music_profiles(user_id uuid PRIMARY KEY, display_name text);
 CREATE TABLE public.music_sections(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, title text);
 CREATE TABLE public.exclusive_tracks(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), artist_user_id uuid NOT NULL, title text NOT NULL, cover_image_url text, audio_file_path text, duration_seconds int, is_published boolean DEFAULT false, price_cents int DEFAULT 0, access_type text DEFAULT 'purchase');
 CREATE TABLE public.conversations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), type text NOT NULL, name text, created_by uuid NOT NULL, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
 CREATE TABLE public.conversation_participants(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), conversation_id uuid REFERENCES public.conversations(id) ON DELETE CASCADE, user_id uuid NOT NULL, is_muted boolean DEFAULT false, UNIQUE(conversation_id,user_id));
 CREATE SCHEMA net;
 CREATE TABLE net.calls(url text, body jsonb, headers jsonb);
 CREATE FUNCTION net.http_post(url text, body jsonb DEFAULT '{}', params jsonb DEFAULT '{}', headers jsonb DEFAULT '{}', timeout_milliseconds int DEFAULT 5000) RETURNS bigint LANGUAGE sql AS $$ INSERT INTO net.calls VALUES (url, body, headers) RETURNING 1::bigint $$;
 CREATE TABLE public.notification_preferences(user_id uuid PRIMARY KEY, push_enabled boolean, email_enabled boolean, messages_enabled boolean, event_reminders_enabled boolean);
`);
await db.exec(await readFile("supabase/migrations/20261128200000_track_artist_name.sql", "utf8"));
const files = {
  a: ["supabase/migrations/20261128210000_listening_parties.sql", "supabase/rollbacks/20261128210000_listening_parties.down.sql"],
  b: ["supabase/migrations/20261128220000_listening_party_schedule.sql", "supabase/rollbacks/20261128220000_listening_party_schedule.down.sql"],
  c: ["supabase/migrations/20261128230000_listening_party_chat.sql", "supabase/rollbacks/20261128230000_listening_party_chat.down.sql"],
};
for (const phase of PHASES) {
  const sql = await readFile(files[phase][0], "utf8");
  await db.exec(sql);
  await db.exec(sql); // idempotent apply
}

const HOST = "00000000-0000-0000-0000-0000000000a1";
const G1 = "00000000-0000-0000-0000-0000000000b1";
const G2 = "00000000-0000-0000-0000-0000000000b2";
const STRANGER = "00000000-0000-0000-0000-0000000000c1";
const BLOCKED = "00000000-0000-0000-0000-0000000000d1";
const OTHER_ARTIST = "00000000-0000-0000-0000-0000000000e1";
for (const [id, name] of [[HOST, "Cadre"], [G1, "Guest One"], [G2, "Guest Two"], [STRANGER, "Stranger"], [BLOCKED, "Blocked"], [OTHER_ARTIST, "Other"]]) {
  await db.query("INSERT INTO auth.users VALUES($1,$2)", [id, `${name.replace(/ /g, "").toLowerCase()}@example.test`]);
  await db.query("INSERT INTO public.profiles_public VALUES($1,$2,null)", [id, name]);
  await db.query("INSERT INTO public.approved VALUES($1)", [id]);
}
await db.query("INSERT INTO public.music_profiles VALUES($1,'James Blake')", [HOST]);
await db.query("INSERT INTO public.user_blocks VALUES($1,$2)", [BLOCKED, HOST]);
const ins = async (artist, title, path, extra = {}) => (await db.query(
  "INSERT INTO public.exclusive_tracks(artist_user_id,title,audio_file_path,duration_seconds,is_published,price_cents,artist_name) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id",
  [artist, title, path, extra.duration ?? 180, extra.published ?? true, extra.price ?? 499, extra.artistName ?? null],
)).rows[0].id;
const T1 = await ins(HOST, "Alone", `${HOST}/alone.mp3`, { artistName: "Cadre" });
const T2 = await ins(HOST, "Draft Two", `${HOST}/two.mp3`, { published: false });
const NOFILE = await ins(HOST, "No file", null);
const FOREIGN = await ins(OTHER_ARTIST, "Not yours", `${OTHER_ARTIST}/x.mp3`);
const ALBUM = (await db.query("INSERT INTO public.music_sections(user_id,title) VALUES($1,'Night Album') RETURNING id", [HOST])).rows[0].id;
const FOREIGN_ALBUM = (await db.query("INSERT INTO public.music_sections(user_id,title) VALUES($1,'Theirs') RETURNING id", [OTHER_ARTIST])).rows[0].id;
const chat = async (members) => {
  const id = (await db.query("INSERT INTO public.conversations(type,created_by) VALUES('group',$1) RETURNING id", [members[0]])).rows[0].id;
  for (const m of members) await db.query("INSERT INTO public.conversation_participants(conversation_id,user_id) VALUES($1,$2)", [id, m]);
  return id;
};
const DM1 = await chat([HOST, G1]);
const GROUP = await chat([HOST, G1, G2, BLOCKED]);
const NOT_MINE = await chat([STRANGER, G1]);

let checks = 0;
const ok = (label) => console.log(`ok ${++checks} - ${label}`);
async function as(id, role = "authenticated") {
  await db.exec("RESET ROLE");
  await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [id]);
  await db.exec(`SET ROLE ${role}`);
}
const rejects = async (sql, params, pattern) => {
  try { await db.query(sql, params); } catch (e) { if (pattern) assert.match(String(e.message), pattern); return true; }
  return false;
};
const hasB = PHASES.includes("b");
const createSql = hasB
  ? "SELECT public.create_listening_party($1::uuid[],$2::uuid[],$3,$4::uuid,$5::timestamptz,$6) AS id"
  : "SELECT public.create_listening_party($1::uuid[],$2::uuid[],$3,$4::uuid) AS id";
const create = (tracks, chats, title, section = null, startsAt = null, tz = null) =>
  db.query(createSql, hasB ? [tracks, chats, title, section, startsAt, tz] : [tracks, chats, title, section]);

// --- phase A ---
await as(HOST);
assert.equal(await rejects(createSql, hasB ? [[FOREIGN], [DM1], "x", null, null, null] : [[FOREIGN], [DM1], "x", null], /own uploaded songs/), true);
ok("a host cannot start a party with another artist's song");
assert.equal(await rejects(createSql, hasB ? [[NOFILE], [DM1], "x", null, null, null] : [[NOFILE], [DM1], "x", null], /own uploaded songs/), true);
ok("a song without a full file cannot be in a party");
assert.equal(await rejects(createSql, hasB ? [[T1], [NOT_MINE], "x", null, null, null] : [[T1], [NOT_MINE], "x", null], /own chats/), true);
ok("guests only come from chats the host is in");
assert.equal(await rejects(createSql, hasB ? [[T1], [DM1], "x", FOREIGN_ALBUM, null, null] : [[T1], [DM1], "x", FOREIGN_ALBUM], /not yours/), true);
ok("an album must belong to the host");

const party = (await create([T1, T2, T1], [DM1, GROUP], "Night Album", ALBUM)).rows[0].id;
await db.exec("RESET ROLE");
const row = (await db.query("SELECT kind, track_ids, expires_at > now() + interval '11 hours' AS long FROM public.listening_parties WHERE id=$1", [party])).rows[0];
assert.equal(row.kind, "album");
assert.deepEqual(row.track_ids, [T1, T2]);
assert.equal(row.long, true);
ok("album party keeps song order, drops repeats, and is open for 12 hours");
const guests = (await db.query("SELECT user_id FROM public.listening_party_guests WHERE party_id=$1 ORDER BY user_id", [party])).rows.map((r) => r.user_id);
assert.deepEqual(guests, [G1, G2]);
ok("guests are everyone in the picked chats except the host and blocked people");

const pathSql = "SELECT public.party_track_path($1,$2) AS p";
await as(G1);
assert.equal((await db.query(pathSql, [party, T1])).rows[0].p, `${HOST}/alone.mp3`);
assert.equal((await db.query(pathSql, [party, T2])).rows[0].p, `${HOST}/two.mp3`);
ok("a guest gets the full song path for party songs, including a draft premiere");
assert.equal((await db.query(pathSql, [party, FOREIGN])).rows[0]?.p ?? null, null);
ok("a guest gets nothing for songs outside the party");
await as(STRANGER);
assert.equal((await db.query(pathSql, [party, T1])).rows[0]?.p ?? null, null);
ok("someone not invited gets nothing");
await as(BLOCKED);
assert.equal((await db.query(pathSql, [party, T1])).rows[0]?.p ?? null, null);
ok("a blocked member gets nothing");
await as("", "anon");
assert.equal(await rejects(pathSql, [party, T1]), true);
ok("signed-out visitors cannot call it");

await as(G2);
const view = (await db.query("SELECT public.listening_party_view($1) AS v", [party])).rows[0].v;
assert.equal(view.title, "Night Album");
assert.equal(view.host_name, "James Blake");
assert.deepEqual(view.tracks.map((t) => t.title), ["Alone", "Draft Two"]);
assert.equal(view.tracks[0].artist, "Cadre");
assert.equal(view.tracks[1].artist, "James Blake");
assert.equal(view.guests.length, 2);
assert.equal("audio_file_path" in view.tracks[0], false);
ok("guests see the party, per-song credits, and the guest list, never file paths");
await as(STRANGER);
assert.equal((await db.query("SELECT public.listening_party_view($1) AS v", [party])).rows[0]?.v ?? null, null);
assert.equal((await db.query("SELECT count(*)::int AS n FROM public.listening_parties")).rows[0].n, 0);
assert.equal((await db.query("SELECT count(*)::int AS n FROM public.listening_party_guests")).rows[0].n, 0);
ok("people outside the party see no party, guest list or view");
await as(G1);
assert.equal((await db.query("SELECT count(*)::int AS n FROM public.listening_parties")).rows[0].n, 1);
assert.equal(await rejects("INSERT INTO public.listening_party_guests(party_id,user_id) VALUES($1,$2)", [party, STRANGER]), true);
assert.equal(await rejects("UPDATE public.listening_parties SET expires_at = now() + interval '10 years'", []), true);
ok("guests can read their party but cannot add people or extend it");
assert.equal(await rejects("SELECT public.end_listening_party($1)", [party], /Only the host/), true);
ok("only the host can end the party");

await db.exec("RESET ROLE");
await db.query("UPDATE public.approved SET user_id=user_id WHERE false");
await db.query("DELETE FROM public.approved WHERE user_id=$1", [G2]);
await as(G2);
assert.equal((await db.query("SELECT count(*)::int AS n FROM public.listening_parties")).rows[0].n, 0);
ok("a member whose access is pending sees nothing (restrictive gate)");
await db.exec("RESET ROLE");
await db.query("INSERT INTO public.approved VALUES($1)", [G2]);

await as(HOST);
await db.query("SELECT public.end_listening_party($1)", [party]);
await as(G1);
assert.equal((await db.query(pathSql, [party, T1])).rows[0]?.p ?? null, null);
ok("once the host ends the party, guests get no more song paths");
await as(HOST);
const p2 = (await create([T1], [DM1], "Alone")).rows[0].id;
await db.exec("RESET ROLE");
await db.query("UPDATE public.listening_parties SET expires_at = now() - interval '1 second' WHERE id=$1", [p2]);
await as(G1);
assert.equal((await db.query(pathSql, [p2, T1])).rows[0]?.p ?? null, null);
ok("an expired party unlocks nothing");

// --- phase B ---
if (hasB) {
  await as(HOST);
  assert.equal(await rejects(createSql, [[T1], [DM1], "x", null, new Date(Date.now() - 3600e3).toISOString(), "America/New_York"], /start time/), true);
  ok("a start time in the past is refused");
  assert.equal(await rejects(createSql, [[T1], [DM1], "x", null, new Date(Date.now() + 40 * 86400e3).toISOString(), "America/New_York"], /start time/), true);
  ok("a start time more than 30 days out is refused");
  const later = new Date(Date.now() + 3 * 3600e3).toISOString();
  const p3 = (await create([T1], [DM1, GROUP], "Premiere", null, later, "America/New_York")).rows[0].id;
  await db.exec("RESET ROLE");
  const r3 = (await db.query("SELECT starts_tz, expires_at > starts_at + interval '11 hours' AS long FROM public.listening_parties WHERE id=$1", [p3])).rows[0];
  assert.equal(r3.starts_tz, "America/New_York");
  assert.equal(r3.long, true);
  ok("a scheduled party stays open for 12 hours after its start");
  await as(G1);
  assert.equal((await db.query(pathSql, [p3, T1])).rows[0]?.p ?? null, null);
  ok("before the doors open (15 minutes ahead), guests get no song path");
  await db.exec("RESET ROLE");
  await db.query("UPDATE public.listening_parties SET starts_at = now() + interval '10 minutes' WHERE id=$1", [p3]);
  await as(G1);
  assert.equal((await db.query(pathSql, [p3, T1])).rows[0].p, `${HOST}/alone.mp3`);
  ok("15 minutes before the start, guests can load the song");

  // Invite and reminder claims (service role only; each guest once).
  await as(G1);
  assert.equal(await rejects("SELECT * FROM public.claim_listening_party_invites($1)", [p3]), true);
  ok("members cannot claim notification rows");
  await as("", "service_role");
  const invites = (await db.query("SELECT * FROM public.claim_listening_party_invites($1) ORDER BY user_id", [p3])).rows;
  assert.deepEqual(invites.map((r) => r.user_id), [G1, G2]);
  assert.equal(invites[0].email, "guestone@example.test");
  assert.equal(invites[0].host_name, "James Blake");
  assert.equal((await db.query("SELECT * FROM public.claim_listening_party_invites($1)", [p3])).rows.length, 0);
  ok("invites are claimed once per guest, with email and host name, for the service only");
  assert.equal((await db.query("SELECT * FROM public.claim_listening_party_reminders()")).rows.length, 0);
  ok("no reminder before the start time");
  await db.exec("RESET ROLE");
  await db.query("UPDATE public.listening_parties SET starts_at = now() - interval '30 seconds' WHERE id=$1", [p3]);
  await db.query("UPDATE public.listening_parties SET starts_at = now() - interval '3 hours' WHERE id=$1", [p2]);
  await as("", "service_role");
  const due = (await db.query("SELECT * FROM public.claim_listening_party_reminders() ORDER BY user_id")).rows;
  assert.deepEqual(due.map((r) => [r.party_id, r.user_id]), [[p3, G1], [p3, G2]]);
  assert.equal((await db.query("SELECT * FROM public.claim_listening_party_reminders()")).rows.length, 0);
  ok("at the start, each guest of an open party gets one reminder; stale or ended parties none");
  await db.exec("RESET ROLE");
  const wake = (await db.query("SELECT public.wake_listening_party_reminders() AS n")).rows[0].n;
  assert.equal(wake, 0);
  ok("the cron wake does nothing when no runtime URL is set");
  await db.query("INSERT INTO public.listening_party_runtime(id, notify_url, notify_secret) VALUES (1, 'https://example.invalid/functions/v1/notify-listening-party', 'test-secret')");
  assert.equal((await db.query("SELECT public.wake_listening_party_reminders() AS n")).rows[0].n, 0);
  ok("the cron wake sends nothing when no reminder is due");
  await db.query("UPDATE public.listening_party_guests SET reminded_at = NULL WHERE party_id=$1 AND user_id=$2", [p3, G1]);
  assert.equal((await db.query("SELECT public.wake_listening_party_reminders() AS n")).rows[0].n, 1);
  const call = (await db.query("SELECT * FROM net.calls")).rows;
  assert.equal(call.length, 1);
  assert.equal(call[0].headers["x-internal-secret"], "test-secret");
  assert.deepEqual(call[0].body, { mode: "due" });
  ok("with a reminder due, the wake posts once to the notify function with the internal secret");
  await as(G1);
  assert.equal(await rejects("SELECT public.wake_listening_party_reminders()", []), true);
  assert.equal(await rejects("SELECT * FROM public.listening_party_runtime", []), true);
  ok("members cannot run the wake or read the runtime secret");
  await db.exec("RESET ROLE");
}

// --- phase C ---
if (PHASES.includes("c")) {
  await as(HOST);
  const p4 = (await create([T1], [DM1, GROUP], "Chat party", null, null, null)).rows[0].id;
  await db.exec("RESET ROLE");
  const c = (await db.query("SELECT conversation_id FROM public.listening_parties WHERE id=$1", [p4])).rows[0].conversation_id;
  assert.ok(c);
  const conv = (await db.query("SELECT type, name, created_by FROM public.conversations WHERE id=$1", [c])).rows[0];
  assert.equal(conv.type, "group");
  assert.equal(conv.name, "Listening party: Chat party");
  assert.equal(conv.created_by, HOST);
  const members = (await db.query("SELECT user_id FROM public.conversation_participants WHERE conversation_id=$1 ORDER BY user_id", [c])).rows.map((r) => r.user_id);
  assert.deepEqual(members, [HOST, G1, G2]);
  ok("every party gets one group chat with exactly the host and its guests");
  await as(G2);
  const v4 = (await db.query("SELECT public.listening_party_view($1) AS v", [p4])).rows[0].v;
  assert.equal(v4.conversation_id, c);
  ok("the party view links the party chat");
}

await db.exec("RESET ROLE");
for (const phase of [...PHASES].reverse()) {
  await db.exec(await readFile(files[phase][1], "utf8"));
  if (phase === "c") {
    const col = (await db.query("SELECT count(*)::int AS n FROM information_schema.columns WHERE table_name='listening_parties' AND column_name='conversation_id'")).rows[0].n;
    const chats = (await db.query("SELECT count(*)::int AS n FROM public.conversations WHERE name LIKE 'Listening party:%'")).rows[0].n;
    assert.equal(col, 0);
    assert.ok(chats >= 1, "party chats stay as ordinary group chats");
    ok("rolling back phase C unlinks party chats and keeps the conversations");
  }
  if (phase === "b") {
    const sig = (await db.query("SELECT pg_get_function_identity_arguments(oid) AS a FROM pg_proc WHERE proname='create_listening_party'")).rows.map((r) => r.a);
    assert.deepEqual(sig, ["p_track_ids uuid[], p_conversation_ids uuid[], p_title text, p_section_id uuid"]);
    const cols = (await db.query("SELECT count(*)::int AS n FROM information_schema.columns WHERE table_name='listening_parties' AND column_name IN ('starts_at','starts_tz')")).rows[0].n;
    assert.equal(cols, 0);
    ok("rolling back phase B restores the phase A functions and columns");
  }
}
const left = (await db.query("SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema='public' AND table_name LIKE 'listening_part%'")).rows[0].n;
const fns = (await db.query("SELECT count(*)::int AS n FROM pg_proc WHERE proname LIKE '%listening_part%' OR proname='party_track_path'")).rows[0].n;
assert.equal(left, 0);
assert.equal(fns, 0);
ok("rollbacks remove every table and function");
await db.close();
console.log(`# ${checks} checks passed (phases ${PHASES.join(",")})`);
