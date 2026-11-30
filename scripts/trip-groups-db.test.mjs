// EE-48 on a throwaway Postgres (PGlite): public/private trips, organizer invites, join requests,
// chat roles, trip sub chats (organizer reads all), and claimable tasks that post to the main chat.
// The chat tables, policies and helper functions are copied from staging (vjdrihmriufkameqngfg,
// 2026-11-30); the trip tables come from the real migrations. Every check runs as `authenticated`
// with RLS on, through the same RPCs and table calls the app makes.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { tripDb } from "./trip-db-harness.mjs";

const MIGRATION = "supabase/migrations/20261130200000_trip_privacy_roles_subchats.sql";
const ROLLBACK = "supabase/rollbacks/20261130200000_trip_privacy_roles_subchats.down.sql";
const { db, users, ok, as, root, q, rpc, fails, base, checks: count } = await tripDb();
const [org, amy, bo, cy, dan, eve, fay] = users; // org organizes; eve and fay are outsiders

// An existing (pre-migration) trip, created through the old RPC.
const legacy = await rpc(org, "creative_trip_action", ["create", null, base("Legacy trip")]);

const migration = await readFile(MIGRATION, "utf8");
await db.exec(migration);
await db.exec(migration);
ok("migration applies twice over an existing trip");

const listed = async (uid) => (await rpc(uid, "creative_trip_list", [null, null, null])).map((t) => t.id);
assert.equal((await rpc(org, "creative_trip_snapshot", [legacy.id])).visibility, "public");
assert.ok((await listed(eve)).includes(legacy.id));
ok("existing trips become public and stay listed to everyone, as before");

// ---- private trip ----
const priv = await rpc(org, "creative_trip_create", [{ ...base("Private chef week"), visibility: "private" }]);
assert.equal(priv.visibility, "private");
assert.ok(!(await listed(eve)).includes(priv.id));
await fails(rpc(eve, "creative_trip_snapshot", [priv.id]), /Join this trip/);
await fails(rpc(eve, "creative_trip_request", [priv.id, "let me in"]), /invite only/);
await fails(q(eve, "SELECT * FROM public.creative_trips"), /permission denied/);
assert.equal((await q(eve, "SELECT id FROM public.conversations WHERE id=$1", [priv.conversation_id])).length, 0);
assert.equal((await q(eve, "SELECT id FROM public.messages WHERE conversation_id=$1", [priv.conversation_id])).length, 0);
ok("private trip: not listed, not readable, takes no requests, its chat is invisible to outsiders");

await fails(q(eve, "INSERT INTO public.creative_trip_members(trip_id,user_id) VALUES($1,$2)", [priv.id, eve]), /permission denied/);
await fails(q(eve, "INSERT INTO public.conversation_participants(conversation_id,user_id) VALUES($1,$2)", [priv.conversation_id, eve]), /row-level security|Join through/);
await fails(q(eve, "INSERT INTO public.creative_trip_join_requests(trip_id,user_id,status) VALUES($1,$2,'approved')", [priv.id, eve]), /permission denied/);
await fails(q(eve, "INSERT INTO public.creative_trip_invites(trip_id,user_id,status) VALUES($1,$2,'accepted')", [priv.id, eve]), /permission denied/);
await root();
await fails(db.query("INSERT INTO public.creative_trip_members(trip_id,user_id) VALUES($1,$2)", [priv.id, eve]), /organizer approves/);
ok("nobody self-joins: no table writes, the chat refuses non-travelers, and the gate needs an approval or an accepted invite");

await fails(rpc(eve, "creative_trip_invite", [priv.id, fay]), /Only the organizer/);
assert.equal((await rpc(org, "creative_trip_invite", [priv.id, amy])).status, "pending");
assert.equal((await rpc(org, "creative_trip_invite", [priv.id, bo])).status, "pending");
assert.equal((await rpc(org, "creative_trip_invite", [priv.id, cy])).status, "pending");
assert.equal((await rpc(org, "creative_trip_invite", [priv.id, fay])).status, "pending");
const amyList = await rpc(amy, "creative_trip_list", [null, null, null]);
assert.equal(amyList.find((t) => t.id === priv.id)?.invited, true);
assert.equal((await q(amy, "SELECT user_id FROM public.creative_trip_invites")).length, 1);
assert.equal((await q(eve, "SELECT user_id FROM public.creative_trip_invites")).length, 0);
assert.equal((await rpc(amy, "creative_trip_invites_list", [null])).length, 1);
assert.equal((await rpc(amy, "creative_trip_invites_list", [priv.id])).length, 0);
assert.equal((await rpc(org, "creative_trip_invites_list", [priv.id])).length, 4);
await root();
assert.equal((await db.query("SELECT count(*)::int n FROM public.notifications WHERE type='trip_invite'")).rows[0].n, 4);
ok("only the organizer invites; invitees see the trip and their own invite, nobody else sees invite rows");

let snap = await rpc(amy, "creative_trip_invite_answer", [priv.id, true]);
assert.ok(snap.members.some((m) => m.user_id === amy));
await rpc(bo, "creative_trip_invite_answer", [priv.id, true]);
await rpc(cy, "creative_trip_invite_answer", [priv.id, true]);
assert.equal((await rpc(fay, "creative_trip_invite_answer", [priv.id, false])).status, "declined");
await fails(rpc(fay, "creative_trip_invite_answer", [priv.id, true]), /Invite not found/);
await fails(rpc(org, "creative_trip_invite", [priv.id, fay]), /already passed/);
await rpc(org, "creative_trip_invite", [priv.id, dan]);
await rpc(org, "creative_trip_invite_revoke", [priv.id, dan]);
await fails(rpc(dan, "creative_trip_invite_answer", [priv.id, true]), /Invite not found/);
await fails(rpc(eve, "creative_trip_invite_answer", [priv.id, true]), /Invite not found/);
assert.equal((await q(amy, "SELECT id FROM public.conversations WHERE id=$1", [priv.conversation_id])).length, 1);
ok("invitees accept into the trip and its chat, or decline; revoked and declined invites cannot be used");

// ---- public trip: requests, organizer decides ----
const pub = await rpc(org, "creative_trip_create", [{ ...base("Open shoot"), visibility: "public" }]);
assert.ok((await listed(eve)).includes(pub.id));
assert.equal((await rpc(eve, "creative_trip_request", [pub.id, "I shoot film"])).status, "pending");
await rpc(org, "creative_trip_invite", [pub.id, amy]);
await rpc(amy, "creative_trip_invite_answer", [pub.id, true]);
await fails(rpc(amy, "creative_trip_answer", [pub.id, eve, true]), /Only the organizer/);
await fails(rpc(eve, "creative_trip_answer", [pub.id, eve, true]), /Only the organizer/);
await fails(q(eve, "UPDATE public.creative_trip_join_requests SET status='approved' WHERE user_id=$1", [eve]), /permission denied/);
await rpc(org, "creative_trip_answer", [pub.id, eve, true]);
assert.ok((await rpc(eve, "creative_trip_snapshot", [pub.id])).members.some((m) => m.user_id === eve));
ok("public trip: anyone asks, only the organizer approves; the requester cannot approve themselves");

await fails(rpc(amy, "creative_trip_set_visibility", [pub.id, "private"]), /Only the organizer/);
await rpc(org, "creative_trip_set_visibility", [pub.id, "private"]);
assert.ok(!(await listed(fay)).includes(pub.id));
await fails(rpc(fay, "creative_trip_request", [pub.id, ""]), /invite only/);
await rpc(org, "creative_trip_set_visibility", [pub.id, "public"]);
assert.ok((await listed(fay)).includes(pub.id));
ok("the organizer can switch a trip between public and private");

// ---- chat roles ----
const chat = priv.conversation_id;
assert.equal(await rpc(amy, "set_chat_role", [chat, amy, "  Chef  "]), "Chef");
assert.equal((await q(bo, "SELECT project_role_name r FROM public.conversation_participants WHERE conversation_id=$1 AND user_id=$2", [chat, amy]))[0].r, "Chef");
assert.equal((await q(eve, "SELECT project_role_name FROM public.conversation_participants WHERE conversation_id=$1", [chat])).length, 0);
await fails(rpc(bo, "set_chat_role", [chat, amy, "Dishwasher"]), /only change your own/);
await fails(rpc(eve, "set_chat_role", [chat, eve, "Chef"]), /not in this chat/);
await fails(rpc(bo, "set_chat_role", [chat, bo, "Organizer"]), /describes what you do/);
await fails(rpc(bo, "set_chat_role", [chat, bo, "x".repeat(41)]), /40 characters/);
assert.equal(await rpc(org, "set_chat_role", [chat, org, "Organizer"]), "Organizer");
assert.equal(await rpc(org, "set_chat_role", [chat, bo, "Sous chef"]), "Sous chef");
assert.equal(await rpc(bo, "set_chat_role", [chat, bo, ""]), null);
await fails(q(bo, "UPDATE public.conversation_participants SET project_role_name='Owner' WHERE conversation_id=$1 AND user_id=$2", [chat, bo]), /members list/);
await q(bo, "UPDATE public.conversation_participants SET is_muted=true WHERE conversation_id=$1 AND user_id=$2", [chat, bo]);
ok("chat roles: set your own (40 chars, no authority words), organizer sets anyone's, direct edits blocked, muting still works");

// ---- sub chats ----
const sub = await rpc(amy, "creative_trip_subchat_create", [priv.id, "Chef", [bo]]);
await fails(rpc(amy, "creative_trip_subchat_create", [priv.id, "Chef 2", [eve]]), /come from the trip/);
await fails(rpc(eve, "creative_trip_subchat_create", [priv.id, "Spy", [amy]]), /Only travelers/);
await fails(q(eve, "INSERT INTO public.conversations(type,name,created_by,parent_conversation_id) VALUES('group','Spy',$1,$2)", [eve, chat]), /Only travelers/);
await fails(q(amy, "INSERT INTO public.conversations(type,name,created_by,parent_conversation_id) VALUES('group','Nested',$1,$2)", [amy, sub]), /their own subgroups/);
await fails(q(amy, "INSERT INTO public.conversation_participants(conversation_id,user_id) VALUES($1,$2)", [sub, eve]), /come from the trip/);
const subRow = (await q(amy, "SELECT visibility, type, parent_conversation_id FROM public.conversations WHERE id=$1", [sub]))[0];
assert.deepEqual(subRow, { visibility: "private", type: "group", parent_conversation_id: chat });
assert.equal((await q(bo, "SELECT project_role_name r FROM public.conversation_participants WHERE conversation_id=$1 AND user_id=$2", [sub, amy]))[0].r, "Chef");
ok("sub chats: travelers open them from the trip chat with travelers only; roles carry over; no nesting, no outsiders");

await q(amy, "INSERT INTO public.messages(conversation_id,sender_id,content) VALUES($1,$2,'Prep list is up')", [sub, amy]);
assert.equal((await q(bo, "SELECT id FROM public.messages WHERE conversation_id=$1", [sub])).length, 1);
assert.equal((await q(cy, "SELECT id FROM public.messages WHERE conversation_id=$1", [sub])).length, 0);
assert.equal((await q(eve, "SELECT id FROM public.messages WHERE conversation_id=$1", [sub])).length, 0);
assert.equal((await q(org, "SELECT id FROM public.messages WHERE conversation_id=$1", [sub])).length, 1);
assert.equal((await q(org, "SELECT user_id FROM public.conversation_participants WHERE conversation_id=$1", [sub])).length, 2);
await fails(q(org, "INSERT INTO public.messages(conversation_id,sender_id,content) VALUES($1,$2,'hi')", [sub, org]), /row-level security/);
await fails(q(cy, "INSERT INTO public.messages(conversation_id,sender_id,content) VALUES($1,$2,'hi')", [sub, cy]), /row-level security/);
const orgSubs = await rpc(org, "creative_trip_subchats", [priv.id]);
assert.equal(orgSubs.length, 1);
assert.equal(orgSubs[0].is_member, false);
assert.equal((await rpc(cy, "creative_trip_subchats", [priv.id])).length, 0);
assert.equal((await rpc(bo, "creative_trip_subchats", [priv.id])).length, 1);
assert.equal((await rpc(eve, "creative_trip_subchats", [priv.id])).length, 0);
ok("sub chat members read and post; other travelers and outsiders cannot; the organizer reads every sub chat but does not post");

await fails(rpc(cy, "creative_trip_subchat_add", [sub, [cy]]), /Only whoever opened/);
assert.equal(await rpc(org, "creative_trip_subchat_add", [sub, [cy]]), 1);
assert.equal(await rpc(amy, "creative_trip_subchat_add", [sub, [cy]]), 0);
await fails(rpc(amy, "creative_trip_subchat_add", [sub, [eve]]), /come from the trip/);
ok("the sub chat's opener or the organizer adds travelers; outsiders never");

// ---- tasks and supplies ----
const add = (uid, row) => q(uid, "INSERT INTO public.creative_trip_board(trip_id,kind,title,subchat_id,created_by) VALUES($1,$2,$3,$4,auth.uid()) RETURNING id", [priv.id, row.kind, row.title, row.subchat_id ?? null]).then((r) => r[0].id);
const task = await add(amy, { kind: "task", title: "Prep sauces", subchat_id: sub });
await root();
await fails(add(dan, { kind: "task", title: "x", subchat_id: sub }), /row-level security|sub chat you are in/); // dan is not on the trip
await fails(add(dan, { kind: "task", title: "x" }), /row-level security/);
await rpc(org, "creative_trip_subchat_create", [priv.id, "Drivers", [bo]]);
await fails(add(cy, { kind: "task", title: "x", subchat_id: (await rpc(org, "creative_trip_subchats", [priv.id])).find((s) => s.name === "Drivers").id }), /sub chat you are in/);
await fails(add(amy, { kind: "stop", title: "x", subchat_id: sub }), /subchat_task/);
assert.equal((await q(eve, "SELECT id FROM public.creative_trip_board WHERE trip_id=$1", [priv.id])).length, 0);
ok("tasks: travelers add them, optionally inside a sub chat they belong to; outsiders see none");

const set = (uid, sql, args) => q(uid, `UPDATE public.creative_trip_board SET ${sql} WHERE id=$1`, args);
await fails(set(bo, "claimed_by=$2", [task, amy]), /only claim things for yourself|already has/);
await set(bo, "claimed_by=$2", [task, bo]);
await fails(set(cy, "claimed_by=$2", [task, cy]), /already has/);
await fails(set(cy, "claimed_by=NULL", [task]), /Only they or the organizer/);
await fails(set(cy, "done=true", [task]), /Only whoever claimed it/);
await fails(set(bo, "completed_by=$2", [task, cy]), /permission denied/);
await set(bo, "done=true", [task]);
const doneRow = (await q(bo, "SELECT done, completed_by FROM public.creative_trip_board WHERE id=$1", [task]))[0];
assert.deepEqual(doneRow, { done: true, completed_by: bo });
const mainLines = await q(cy, "SELECT sender_id, content FROM public.messages WHERE conversation_id=$1", [chat]);
assert.deepEqual(mainLines, [{ sender_id: bo, content: "Task done: Prep sauces (Chef)" }]);
ok("claims: you claim for yourself, others cannot take or tick it; finishing posts one line to the main trip chat");

const supply = await add(cy, { kind: "shopping", title: "Film rolls" });
await set(cy, "claimed_by=$2", [supply, cy]);
await set(org, "claimed_by=NULL", [supply]);
await set(cy, "claimed_by=$2", [supply, cy]);
await set(cy, "done=true", [supply]);
await set(cy, "done=false", [supply]);
await set(cy, "done=true", [supply]);
const lines = (await q(amy, "SELECT content FROM public.messages WHERE conversation_id=$1 ORDER BY created_at", [chat])).map((r) => r.content);
assert.deepEqual(lines, ["Task done: Prep sauces", "Got it: Film rolls", "Got it: Film rolls"].map((l, i) => (i === 0 ? l + " (Chef)" : l)));
ok("supplies: claim, organizer can clear a claim, and each completion is announced in the main chat");

// ---- leaving ----
const stop = await add(bo, { kind: "packing", title: "Knives" });
await set(bo, "claimed_by=$2", [stop, bo]);
await rpc(bo, "creative_trip_action", ["leave", priv.id, {}]);
assert.equal((await q(bo, "SELECT id FROM public.messages WHERE conversation_id=$1", [sub])).length, 0);
await root();
assert.equal((await db.query("SELECT count(*)::int n FROM public.conversation_participants c JOIN public.conversations v ON v.id=c.conversation_id WHERE v.parent_conversation_id=$1 AND c.user_id=$2", [chat, bo])).rows[0].n, 0);
assert.equal((await db.query("SELECT claimed_by FROM public.creative_trip_board WHERE id=$1", [stop])).rows[0].claimed_by, null);
assert.equal((await db.query("SELECT claimed_by FROM public.creative_trip_board WHERE id=$1", [task])).rows[0].claimed_by, bo);
ok("leaving the trip removes you from its sub chats and frees your open claims (finished work keeps your name)");

// ---- other chats untouched ----
const proj = (await db.query("INSERT INTO public.projects(creator_id) VALUES($1) RETURNING id", [dan])).rows[0].id;
const pchat = (await q(dan, "INSERT INTO public.conversations(type,name,created_by,project_id) VALUES('group','Proj',$1,$2) RETURNING id", [dan, proj]))[0].id;
await q(dan, "INSERT INTO public.conversation_participants(conversation_id,user_id,role) VALUES($1,$1::uuid,'owner')".replace("$1::uuid", "$2"), [pchat, dan]);
const psub = (await q(dan, "INSERT INTO public.conversations(type,name,created_by,project_id,parent_conversation_id) VALUES('group','Crew',$1,$2,$3) RETURNING id", [dan, proj, pchat]))[0].id;
assert.ok(psub);
const plain = (await q(eve, "INSERT INTO public.conversations(type,name,created_by) VALUES('group','Plain',$1) RETURNING id", [eve]))[0].id;
await q(eve, "INSERT INTO public.conversation_participants(conversation_id,user_id,role) VALUES($1,$2,'owner')", [plain, eve]);
await fails(q(eve, "INSERT INTO public.conversations(type,name,created_by,parent_conversation_id) VALUES('group','Sub',$1,$2)", [eve, plain]), /same project/);
assert.equal(await rpc(eve, "set_chat_role", [plain, eve, "Producer"]), "Producer");
ok("project subgroups still work, plain groups get roles too, and only project or trip chats can have sub chats");

// ---- grants ----
await root();
const grants = (await db.query(`SELECT p.proname, has_function_privilege('authenticated', p.oid, 'EXECUTE') a, has_function_privilege('anon', p.oid, 'EXECUTE') n
 FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname IN ('creative_trip_create','creative_trip_set_visibility','creative_trip_invite','creative_trip_invite_revoke',
 'creative_trip_invite_answer','creative_trip_invites_list','set_chat_role','creative_trip_subchat_create','creative_trip_subchat_add','creative_trip_subchats','creative_trip_for_chat','creative_trip_list','creative_trip_request',
 'creative_trip_board_claims','creative_trip_board_announce','guard_participant_title','enforce_trip_subchat_member','creative_trip_member_left') ORDER BY 1`)).rows;
const trig = new Set(["creative_trip_board_claims", "creative_trip_board_announce", "guard_participant_title", "enforce_trip_subchat_member", "creative_trip_member_left"]);
for (const g of grants) {
  assert.equal(g.a, !trig.has(g.proname), `authenticated EXECUTE on ${g.proname}`);
  assert.equal(g.n, false, `anon EXECUTE on ${g.proname}`);
}
assert.equal(grants.length, 18);
ok("every new RPC is executable by members (explicit grant), trigger functions are not, anon gets nothing");

// ---- rollback ----
await db.exec(await readFile(ROLLBACK, "utf8"));
assert.equal((await db.query("SELECT count(*)::int n FROM information_schema.columns WHERE table_name='creative_trips' AND column_name='visibility'")).rows[0].n, 0);
assert.ok((await listed(fay)).includes(priv.id), "after rollback every trip is public again");
await fails(rpc(amy, "set_chat_role", [chat, amy, "x"]), /does not exist/);
await db.exec(migration);
assert.equal((await rpc(org, "creative_trip_snapshot", [priv.id])).visibility, "public");
ok("rollback restores the previous functions (all trips public), and the migration re-applies after it");
console.log(`# ${count()} checks passed`);
