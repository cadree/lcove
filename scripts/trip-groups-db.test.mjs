// EE-48 on a throwaway Postgres (PGlite): public/private trips, organizer invites, join requests,
// chat roles, trip sub chats (organizer reads all), and claimable tasks that post to the main chat.
// The chat tables, policies and helper functions are copied from staging (vjdrihmriufkameqngfg,
// 2026-11-30); the trip tables come from the real migrations. Every check runs as `authenticated`
// with RLS on, through the same RPCs and table calls the app makes.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const MIGRATION = "supabase/migrations/20261130200000_trip_privacy_roles_subchats.sql";
const ROLLBACK = "supabase/rollbacks/20261130200000_trip_privacy_roles_subchats.down.sql";
const db = new PGlite();
await db.exec(`
 CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
 CREATE SCHEMA auth;
 CREATE TABLE auth.users(id uuid PRIMARY KEY);
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 GRANT USAGE ON SCHEMA public,auth TO authenticated, anon;
 GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;
 CREATE TYPE public.group_visibility AS ENUM ('public','private','discoverable');
 CREATE TYPE public.group_member_role AS ENUM ('owner','moderator','member');
 CREATE TABLE public.profiles(user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,display_name text,avatar_url text,bio text,city text,city_display text,city_key text,onboarding_completed boolean DEFAULT true,access_status text DEFAULT 'active',is_suspended boolean DEFAULT false);
 CREATE VIEW public.profiles_public AS SELECT * FROM public.profiles;
 GRANT SELECT ON public.profiles_public TO authenticated;
 CREATE TABLE public.projects(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), creator_id uuid);
 CREATE TABLE public.project_applications(project_id uuid, applicant_id uuid, status text);
 CREATE TABLE public.project_clients(project_id uuid, client_user_id uuid, status text);
 CREATE TABLE public.conversations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),type text NOT NULL CHECK(type IN('direct','group')),name text,avatar_url text,created_by uuid,
  created_at timestamptz DEFAULT clock_timestamp(),updated_at timestamptz DEFAULT now(),visibility public.group_visibility DEFAULT 'private',topic text,description text,max_members integer DEFAULT 100,
  is_community_hub boolean DEFAULT false,project_id uuid,cover_image_url text,collective_topic text DEFAULT 'general',join_requests_enabled boolean DEFAULT false,is_client_chat boolean DEFAULT false,
  parent_conversation_id uuid REFERENCES public.conversations(id) ON DELETE CASCADE);
 CREATE TABLE public.conversation_participants(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),conversation_id uuid REFERENCES public.conversations(id) ON DELETE CASCADE,user_id uuid,
  joined_at timestamptz DEFAULT clock_timestamp(),last_read_at timestamptz DEFAULT now(),is_muted boolean DEFAULT false,role public.group_member_role DEFAULT 'member',project_role_name text,UNIQUE(conversation_id,user_id));
 CREATE TABLE public.messages(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),conversation_id uuid,sender_id uuid,content text,media_url text,media_type text,deleted_at timestamptz,
  shared_post_id uuid,shared_story_id uuid,shared_profile_id uuid,shared_from_message_id uuid,created_at timestamptz DEFAULT clock_timestamp());
 CREATE TABLE public.collective_join_requests(conversation_id uuid,user_id uuid,status text DEFAULT 'pending',UNIQUE(conversation_id,user_id));
 CREATE TABLE public.notifications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid,type text,title text,body text,data jsonb);
 CREATE FUNCTION public.purge_user_personal_data(target uuid) RETURNS void LANGUAGE plpgsql AS $$ BEGIN DELETE FROM public.conversation_participants WHERE user_id=target; END $$;
 CREATE TABLE public.user_blocks(blocker_id uuid,blocked_id uuid);
 CREATE TABLE public.collab_invites(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),sender_id uuid NOT NULL,recipient_id uuid NOT NULL,status text NOT NULL DEFAULT 'pending',conversation_id uuid);
 CREATE FUNCTION public.either_blocked(a uuid,b uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM public.user_blocks WHERE (blocker_id=a AND blocked_id=b) OR (blocker_id=b AND blocked_id=a)) $$;
 CREATE FUNCTION public.has_blocked(a uuid,b uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM public.user_blocks WHERE blocker_id=a AND blocked_id=b) $$;
 GRANT SELECT,INSERT,UPDATE,DELETE ON public.conversations,public.conversation_participants,public.messages TO authenticated;

 CREATE FUNCTION public.is_conversation_participant(conv_id uuid, uid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (SELECT 1 FROM public.conversation_participants WHERE conversation_id = conv_id AND user_id = uid) $$;
 CREATE FUNCTION public.is_conversation_admin(p_conversation_id uuid, p_user_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT p_user_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.conversation_participants WHERE conversation_id = p_conversation_id AND user_id = p_user_id
   AND role IN ('owner'::public.group_member_role, 'moderator'::public.group_member_role)); $$;
 CREATE FUNCTION public.can_self_join_conversation(p_conversation_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM public.conversations c WHERE c.id = p_conversation_id
   AND ((c.type = 'group' AND c.visibility = 'public'::public.group_visibility)
    OR EXISTS (SELECT 1 FROM public.collective_join_requests r WHERE r.conversation_id = c.id AND r.user_id = auth.uid() AND r.status = 'approved'))); $$;
 CREATE FUNCTION public.is_project_creator(p_project_id uuid, p_user_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (SELECT 1 FROM public.projects WHERE id = p_project_id AND creator_id = p_user_id) $$;
 CREATE FUNCTION public.is_project_client(p_project_id uuid, p_user_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (SELECT 1 FROM public.project_clients WHERE project_id = p_project_id AND client_user_id = p_user_id AND status = 'accepted') $$;
 CREATE FUNCTION public.can_read_conversation(p_conversation_id uuid, p_user_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT p_user_id IS NOT NULL AND p_user_id IS NOT DISTINCT FROM auth.uid() AND (public.is_conversation_participant(p_conversation_id, p_user_id)
   OR EXISTS (SELECT 1 FROM public.conversations c JOIN public.projects p ON p.id = c.project_id WHERE c.id = p_conversation_id AND p.creator_id = p_user_id)); $$;
 CREATE FUNCTION public.sender_blocked_in_conversation(_conversation_id uuid, _sender uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (SELECT 1 FROM public.conversation_participants cp WHERE cp.conversation_id = _conversation_id AND cp.user_id <> _sender AND public.either_blocked(cp.user_id, _sender)); $$;
 CREATE FUNCTION public.guard_participant_role() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
 BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role AND current_user IN ('authenticated', 'anon') THEN RAISE EXCEPTION 'Only the group owner can change roles' USING ERRCODE = '42501'; END IF;
  RETURN NEW;
 END $$;
 CREATE TRIGGER guard_participant_role BEFORE UPDATE OF role ON public.conversation_participants FOR EACH ROW EXECUTE FUNCTION public.guard_participant_role();
 CREATE FUNCTION public.enforce_project_conversation() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
 DECLARE parent public.conversations%ROWTYPE;
 BEGIN
  IF NEW.project_id IS NULL AND NEW.parent_conversation_id IS NULL THEN RETURN NEW; END IF;
  IF NEW.created_by IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Conversation creator must be the signed-in user'; END IF;
  IF NEW.parent_conversation_id IS NOT NULL THEN
   SELECT * INTO parent FROM public.conversations WHERE id = NEW.parent_conversation_id;
   IF parent.project_id IS NULL OR NEW.project_id IS DISTINCT FROM parent.project_id THEN RAISE EXCEPTION 'Subgroup must stay on the same project'; END IF;
   NEW.type := 'group'; NEW.visibility := 'private'; RETURN NEW;
  END IF;
  RETURN NEW;
 END $$;
 CREATE TRIGGER enforce_project_conversation BEFORE INSERT ON public.conversations FOR EACH ROW EXECUTE FUNCTION public.enforce_project_conversation();
 CREATE FUNCTION public.prevent_blocked_participant() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
 BEGIN
  IF public.either_blocked(NEW.user_id, auth.uid()) THEN RAISE EXCEPTION 'You cannot message this person' USING ERRCODE = '42501'; END IF;
  RETURN NEW;
 END $$;
 CREATE TRIGGER prevent_blocked_participant BEFORE INSERT ON public.conversation_participants FOR EACH ROW EXECUTE FUNCTION public.prevent_blocked_participant();

 ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
 ALTER TABLE public.conversation_participants ENABLE ROW LEVEL SECURITY;
 ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
 CREATE POLICY "Users can create conversations" ON public.conversations FOR INSERT WITH CHECK (auth.uid() = created_by);
 CREATE POLICY "Users can view conversations they belong to or own" ON public.conversations FOR SELECT
  USING (public.is_conversation_participant(id, auth.uid()) OR created_by = auth.uid() OR public.can_read_conversation(id, auth.uid()));
 CREATE POLICY "Creators can update group conversations" ON public.conversations FOR UPDATE USING ((auth.uid() = created_by) AND (type = 'group'));
 CREATE POLICY "Members join by invite, approval or an open group" ON public.conversation_participants FOR INSERT WITH CHECK (
  EXISTS (SELECT 1 FROM public.conversations c WHERE c.id = conversation_participants.conversation_id AND c.created_by = auth.uid())
  OR (public.is_conversation_admin(conversation_id, auth.uid()) AND role IS DISTINCT FROM 'owner'::public.group_member_role)
  OR (user_id = auth.uid() AND role = 'member'::public.group_member_role AND public.can_self_join_conversation(conversation_id)));
 CREATE POLICY "Users can leave conversations" ON public.conversation_participants FOR DELETE USING (user_id = auth.uid());
 CREATE POLICY "Users can update their own participation" ON public.conversation_participants FOR UPDATE USING (user_id = auth.uid());
 CREATE POLICY "Users can view participants of chats they can read" ON public.conversation_participants FOR SELECT USING (public.can_read_conversation(conversation_id, auth.uid()));
 CREATE POLICY "Users can send messages to their conversations" ON public.messages FOR INSERT TO authenticated
  WITH CHECK ((auth.uid() = sender_id) AND public.is_conversation_participant(conversation_id, auth.uid()) AND (NOT public.sender_blocked_in_conversation(conversation_id, auth.uid())));
 CREATE POLICY "Users can view messages in chats they can read" ON public.messages FOR SELECT
  USING (public.can_read_conversation(conversation_id, auth.uid()) AND deleted_at IS NULL AND NOT public.either_blocked(auth.uid(), sender_id));
`);
const moderation = await readFile("supabase/migrations/20261020181000_app_store_readiness.sql", "utf8");
await db.exec(moderation.slice(moderation.indexOf("CREATE OR REPLACE FUNCTION public.objectionable_text"), moderation.indexOf("CREATE OR REPLACE FUNCTION public.reject_objectionable_text")));
const old = await readFile("supabase/migrations/20261020220000_story_like_notices_and_direct_chats.sql", "utf8");
await db.exec(old.slice(old.indexOf("CREATE OR REPLACE FUNCTION public.get_or_create_direct_conversation")));
for (const file of ["20261114090000_creative_discovery.sql", "20261114091000_travel_pledges.sql", "20261114120000_people_discovery_v2.sql", "20261114171000_trip_join_requests.sql", "20261114172000_trip_board.sql"])
  await db.exec(await readFile(`supabase/migrations/${file}`, "utf8"));
// Same default as ether-prod (20261018211500): new public functions are not executable by members.
await db.exec("ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC");

const users = Array.from({ length: 7 }, (_, i) => `00000000-0000-4000-b000-00000000000${i + 1}`);
const [org, amy, bo, cy, dan, eve, fay] = users; // org organizes; eve and fay are outsiders
for (const [i, id] of users.entries()) {
  await db.query("INSERT INTO auth.users VALUES($1)", [id]);
  await db.query("INSERT INTO public.profiles(user_id,display_name) VALUES($1,$2)", [id, ["Org", "Amy", "Bo", "Cy", "Dan", "Eve", "Fay"][i]]);
}
let checks = 0;
const ok = (label) => console.log(`ok ${++checks} - ${label}`);
const as = async (uid) => {
  await db.exec("RESET ROLE");
  await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [uid]);
  await db.exec("SET ROLE authenticated");
};
const root = () => db.exec("RESET ROLE");
const q = async (uid, sql, args = []) => { await as(uid); try { return (await db.query(sql, args)).rows; } finally { await root(); } };
const rpc = async (uid, fn, args) => (await q(uid, `SELECT public.${fn}(${args.map((_, i) => `$${i + 1}`).join(",")}) v`, args))[0].v;
const fails = (p, re) => assert.rejects(p, re);
const base = (title) => ({ title, city_key: "lisbon|pt", city_label: "Lisbon, Portugal", starts_on: "2099-05-01", ends_on: "2099-05-06", capacity: 6, notes: "Shoot week" });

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
console.log(`# ${checks} checks passed`);
