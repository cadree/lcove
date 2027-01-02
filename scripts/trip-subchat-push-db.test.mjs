// EE-48 follow-up on a throwaway Postgres (PGlite): removing people from a trip sub chat (RLS read
// access goes at once, open claims in that sub chat are released) and task-done notices / push
// targets (organizer plus the people it concerns, never the person who finished it; message prefs
// and mutes respected). Runs as `authenticated` with RLS on, through the RPCs and table calls the app makes.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { tripDb } from "./trip-db-harness.mjs";

const EE48 = "supabase/migrations/20261130200000_trip_privacy_roles_subchats.sql";
const MIGRATION = "supabase/migrations/20261130230000_trip_subchat_remove_and_task_push.sql";
const ROLLBACK = "supabase/rollbacks/20261130230000_trip_subchat_remove_and_task_push.down.sql";
const { db, users, ok, root, q, rpc, fails, base, checks: count } = await tripDb();
const [org, amy, bo, cy, dan, eve] = users; // org organizes; amy opens the Chef sub chat; eve is an outsider
await db.exec(await readFile(EE48, "utf8"));
const migration = await readFile(MIGRATION, "utf8");
await db.exec(migration);
await db.exec(migration);
ok("migration applies twice on top of EE-48");

const trip = await rpc(org, "creative_trip_create", [{ ...base("Chef week"), visibility: "private" }]);
for (const u of [amy, bo, cy, dan]) {
  await rpc(org, "creative_trip_invite", [trip.id, u]);
  await rpc(u, "creative_trip_invite_answer", [trip.id, true]);
}
const chat = trip.conversation_id;
const sub = await rpc(amy, "creative_trip_subchat_create", [trip.id, "Chef", [bo, cy]]);
const add = (uid, row) => q(uid, "INSERT INTO public.creative_trip_board(trip_id,kind,title,subchat_id,created_by) VALUES($1,$2,$3,$4,auth.uid()) RETURNING id", [trip.id, row.kind, row.title, row.subchat_id ?? null]).then((r) => r[0].id);
const set = (uid, sql, args) => q(uid, `UPDATE public.creative_trip_board SET ${sql} WHERE id=$1`, args);
const reads = async (uid) => (await q(uid, "SELECT id FROM public.messages WHERE conversation_id=$1", [sub])).length;
const members = async () => { await root(); return (await db.query("SELECT user_id FROM public.conversation_participants WHERE conversation_id=$1 ORDER BY user_id", [sub])).rows.map((r) => r.user_id); };
const claimOf = async (id) => { await root(); return (await db.query("SELECT claimed_by FROM public.creative_trip_board WHERE id=$1", [id])).rows[0].claimed_by; };
await q(amy, "INSERT INTO public.messages(conversation_id,sender_id,content) VALUES($1,$2,'hi chef crew')", [sub, amy]);

// ---- removal ----
const boTask = await add(amy, { kind: "task", title: "Sauces", subchat_id: sub });
const boDone = await add(amy, { kind: "task", title: "Groceries", subchat_id: sub });
const boMain = await add(bo, { kind: "shopping", title: "Knives" });
await set(bo, "claimed_by=$2", [boTask, bo]);
await set(bo, "claimed_by=$2", [boDone, bo]);
await set(bo, "done=true", [boDone]);
await set(bo, "claimed_by=$2", [boMain, bo]);
assert.equal(await reads(bo), 1);
await fails(rpc(cy, "creative_trip_subchat_remove", [sub, bo]), /Only whoever opened this sub chat or the organizer/);
await fails(rpc(eve, "creative_trip_subchat_remove", [sub, bo]), /Only whoever opened|not found/);
await fails(rpc(dan, "creative_trip_subchat_remove", [sub, bo]), /Only whoever opened/);
assert.deepEqual(await rpc(amy, "creative_trip_subchat_remove", [sub, bo]), { status: "removed" });
assert.equal(await reads(bo), 0);
assert.equal((await q(bo, "SELECT id FROM public.conversations WHERE id=$1", [sub])).length, 0);
assert.equal((await q(bo, "SELECT user_id FROM public.conversation_participants WHERE conversation_id=$1", [sub])).length, 0);
await fails(q(bo, "INSERT INTO public.messages(conversation_id,sender_id,content) VALUES($1,$2,'x')", [sub, bo]), /row-level security/);
assert.equal(await claimOf(boTask), null);
assert.equal(await claimOf(boDone), bo, "finished work keeps the name");
assert.equal(await claimOf(boMain), bo, "claims outside that sub chat are untouched");
assert.ok(!(await members()).includes(bo));
assert.equal((await rpc(bo, "creative_trip_subchats", [trip.id])).length, 0);
ok("the sub chat's opener removes a member: read and post access go at once, open claims there are released, others stay");

await rpc(amy, "creative_trip_subchat_add", [sub, [bo]]);
await set(bo, "claimed_by=$2", [boTask, bo]);
assert.deepEqual(await rpc(org, "creative_trip_subchat_remove", [sub, bo]), { status: "removed" });
assert.equal(await reads(bo), 0);
assert.equal(await claimOf(boTask), null);
assert.equal(await reads(org), 1, "the organizer still reads the sub chat");
ok("the organizer removes anyone from any sub chat, and keeps reading it");

await set(cy, "claimed_by=$2", [boTask, cy]);
await q(cy, "DELETE FROM public.conversation_participants WHERE conversation_id=$1 AND user_id=$2", [sub, cy]);
assert.equal(await reads(cy), 0);
assert.equal(await claimOf(boTask), null);
await rpc(amy, "creative_trip_subchat_add", [sub, [cy]]);
assert.deepEqual(await rpc(cy, "creative_trip_subchat_remove", [sub, cy]), { status: "left" });
assert.deepEqual(await rpc(cy, "creative_trip_subchat_remove", [sub, cy]), { status: "not_member" });
await fails(q(cy, "DELETE FROM public.conversation_participants WHERE conversation_id=$1 AND user_id=$2 RETURNING 1", [sub, amy]).then((r) => { if (!r.length) throw new Error("no rows: blocked by RLS"); }), /blocked by RLS/);
assert.ok((await members()).includes(amy));
ok("members leave on their own (app delete or the RPC), which also frees their claims; nobody deletes someone else's row directly");

await rpc(amy, "creative_trip_subchat_add", [sub, [org]]);
await fails(rpc(amy, "creative_trip_subchat_remove", [sub, org]), /organizer can only leave on their own/);
assert.deepEqual(await rpc(org, "creative_trip_subchat_remove", [sub, org]), { status: "left" });
ok("the opener cannot remove the organizer");

// ---- task-done notices and push targets ----
await rpc(amy, "creative_trip_subchat_add", [sub, [bo, cy]]); // Chef: amy, bo, cy. Main board: org, amy, bo, cy, dan.
await root();
await db.query("DELETE FROM public.notifications WHERE type='trip_task'");
const notices = async (item) => { await root(); return (await db.query("SELECT user_id, title, body, data FROM public.notifications WHERE type='trip_task' AND data->>'item_id'=$1 ORDER BY user_id", [item])).rows; };
const sorted = (a) => [...a].sort();

const subTask = await add(amy, { kind: "task", title: "Prep sauces", subchat_id: sub });
await set(bo, "claimed_by=$2", [subTask, bo]);
await set(bo, "done=true", [subTask]);
let n = await notices(subTask);
assert.deepEqual(n.map((r) => r.user_id), sorted([org, amy, cy]));
assert.ok(n.every((r) => r.title === "Task done · Chef week" && r.body === "Bo finished: Prep sauces (Chef)"));
assert.ok(n.every((r) => r.data.conversation_id === sub && r.data.completed_by === bo && r.data.push === true));
assert.deepEqual(sorted(await rpc(bo, "creative_trip_task_push_targets", [subTask])), sorted([org, amy, cy]));
ok("sub chat task done: the organizer and the other sub chat members get a notice and a push; the completer does not; other travelers do not");

assert.deepEqual(await rpc(amy, "creative_trip_task_push_targets", [subTask]), []);
assert.deepEqual(await rpc(eve, "creative_trip_task_push_targets", [subTask]), []);
await fails(q(amy, "SELECT * FROM public.creative_trip_task_recipients($1)", [subTask]), /permission denied/);
ok("only the person who finished it can ask for the push targets; the recipient helper is not callable");

await q(cy, "UPDATE public.conversation_participants SET is_muted=true WHERE conversation_id=$1 AND user_id=$2", [sub, cy]);
await root();
await db.query("INSERT INTO public.notification_preferences(user_id,messages_enabled) VALUES($1,false)", [dan]);
const mainSupply = await add(amy, { kind: "shopping", title: "Film rolls" });
await set(amy, "done=true", [mainSupply]);
n = await notices(mainSupply);
assert.deepEqual(n.map((r) => r.user_id), sorted([org, bo, cy]), "every traveler but the completer and dan (message notices off)");
assert.ok(n.every((r) => r.body === "Amy has: Film rolls" && r.data.conversation_id === chat));
assert.deepEqual(sorted(await rpc(amy, "creative_trip_task_push_targets", [mainSupply])), sorted([org, bo, cy]), "cy muted the sub chat, not the main chat");
ok("main board supply done: every traveler but the completer; message preferences off means nothing");

const subTask2 = await add(amy, { kind: "task", title: "Plate dessert", subchat_id: sub });
await set(amy, "done=true", [subTask2]);
n = await notices(subTask2);
assert.deepEqual(n.map((r) => r.user_id), sorted([org, bo, cy]));
assert.equal(n.find((r) => r.user_id === cy).data.push, false);
assert.deepEqual(sorted(await rpc(amy, "creative_trip_task_push_targets", [subTask2])), sorted([org, bo]));
ok("muting a sub chat keeps the in-app notice but drops the push for that chat");

await set(amy, "done=false", [subTask2]);
await set(amy, "done=true", [subTask2]);
assert.equal((await notices(subTask2)).length, 3);
const packing = await add(amy, { kind: "packing", title: "Apron" });
await set(amy, "done=true", [packing]);
assert.equal((await notices(packing)).length, 0);
ok("ticking off and on again does not notify twice within the hour; packing items are personal and never notify");

await root();
await db.query("INSERT INTO public.user_blocks(blocker_id,blocked_id) VALUES($1,$2)", [bo, amy]);
const blocked = await add(amy, { kind: "task", title: "Sharpen knives" });
await set(amy, "done=true", [blocked]);
assert.ok(!(await notices(blocked)).some((r) => r.user_id === bo));
await root();
await db.query("DELETE FROM public.user_blocks");
ok("someone who blocked the completer is not notified");

// ---- grants ----
await root();
const grants = (await db.query(`SELECT p.proname, has_function_privilege('authenticated', p.oid, 'EXECUTE') a, has_function_privilege('anon', p.oid, 'EXECUTE') n, has_function_privilege('service_role', p.oid, 'EXECUTE') s
 FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname IN ('creative_trip_subchat_remove','creative_trip_task_push_targets','creative_trip_task_recipients',
 'creative_trip_subchat_member_left','creative_trip_board_notify','creative_trip_board_claims') ORDER BY 1`)).rows;
const want = { creative_trip_subchat_remove: [true, false, true], creative_trip_task_push_targets: [true, false, true], creative_trip_task_recipients: [false, false, true],
  creative_trip_subchat_member_left: [false, false, false], creative_trip_board_notify: [false, false, false], creative_trip_board_claims: [false, false, false] };
assert.equal(grants.length, 6);
for (const g of grants) assert.deepEqual([g.a, g.n, g.s], want[g.proname], g.proname);
ok("explicit grants: the two RPCs for members and service_role, the recipient helper for service_role only, triggers for nobody, anon nothing");

// ---- rollback ----
await db.exec(await readFile(ROLLBACK, "utf8"));
await fails(rpc(amy, "creative_trip_subchat_remove", [sub, bo]), /does not exist/);
const after = await add(amy, { kind: "task", title: "After rollback" });
await set(amy, "done=true", [after]);
assert.equal((await notices(after)).length, 0);
await db.exec(migration);
assert.deepEqual(await rpc(amy, "creative_trip_subchat_remove", [sub, bo]), { status: "removed" });
ok("rollback drops removal and notices, and the migration re-applies after it");
console.log(`# ${count()} checks passed`);
