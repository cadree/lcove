// Shared PGlite harness for the trip chat DB tests (EE-48). Chat tables, policies and helper
// functions are copied from staging (vjdrihmriufkameqngfg, 2026-11-30); the trip tables come from
// the real migrations up to (not including) 20261130200000. Callers apply the EE-48 migrations.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

export async function tripDb() {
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
   CREATE TABLE public.notifications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid,type text,title text,body text,data jsonb DEFAULT '{}'::jsonb,read_at timestamptz,created_at timestamptz DEFAULT now());
   CREATE TABLE public.notification_preferences(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid UNIQUE,messages_enabled boolean DEFAULT true,push_enabled boolean DEFAULT true);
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
  return { db, users, ok, as, root, q, rpc, fails, base, checks: () => checks };
}
