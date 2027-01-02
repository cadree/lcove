-- EE-48 Creative trips: public or private, organizer invites, a role/title per chat member,
-- sub chats under a trip's main chat (organizer reads all), and tasks/supplies travelers claim.
-- Reuses: creative_trip_join_requests (public trips), conversation_participants.project_role_name
-- (already shown next to sender names), conversations.parent_conversation_id (project subgroups),
-- and the trip board (new 'task' kind plus claims).
-- Every new function revokes PUBLIC/anon and grants EXECUTE explicitly: default privileges on
-- ether-prod and staging do not let members execute new public functions.
-- Re-runnable. Rollback: supabase/rollbacks/20261130200000_trip_privacy_roles_subchats.down.sql
BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Visibility. Existing trips stay public, which is how they behave today.
-- ---------------------------------------------------------------------------
ALTER TABLE public.creative_trips ADD COLUMN IF NOT EXISTS visibility text NOT NULL DEFAULT 'public';
DO $$ BEGIN
 ALTER TABLE public.creative_trips ADD CONSTRAINT creative_trips_visibility_check CHECK (visibility IN ('public','private'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Board columns for claims, completion and sub chat tasks (used by functions below).
ALTER TABLE public.creative_trip_board
 ADD COLUMN IF NOT EXISTS claimed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 ADD COLUMN IF NOT EXISTS completed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 ADD COLUMN IF NOT EXISTS completed_at timestamptz,
 ADD COLUMN IF NOT EXISTS subchat_id uuid REFERENCES public.conversations(id) ON DELETE SET NULL;
ALTER TABLE public.creative_trip_board DROP CONSTRAINT IF EXISTS creative_trip_board_kind_check;
ALTER TABLE public.creative_trip_board ADD CONSTRAINT creative_trip_board_kind_check CHECK (kind IN ('stop','photo','packing','shopping','task'));
DO $$ BEGIN
 ALTER TABLE public.creative_trip_board ADD CONSTRAINT creative_trip_board_subchat_task CHECK (subchat_id IS NULL OR kind='task');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS creative_trip_board_subchat ON public.creative_trip_board(subchat_id) WHERE subchat_id IS NOT NULL;
GRANT UPDATE(claimed_by) ON public.creative_trip_board TO authenticated;

-- ---------------------------------------------------------------------------
-- 2. Invites. Only the organizer invites; only the invitee answers.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.creative_trip_invites (
 trip_id uuid NOT NULL REFERENCES public.creative_trips(id) ON DELETE CASCADE,
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 invited_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','declined','revoked')),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (trip_id, user_id)
);
CREATE INDEX IF NOT EXISTS creative_trip_invites_user ON public.creative_trip_invites(user_id, status);
ALTER TABLE public.creative_trip_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creative_trip_invites FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.creative_trip_invites FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.creative_trip_invites TO authenticated;
DROP POLICY IF EXISTS trip_invites_read ON public.creative_trip_invites;
CREATE POLICY trip_invites_read ON public.creative_trip_invites FOR SELECT TO authenticated
 USING (user_id = auth.uid() OR public.creative_trip_organizer(trip_id));

-- The organizer (at creation), an approved request, or an accepted invite puts someone on a trip.
CREATE OR REPLACE FUNCTION public.creative_trip_member_gate() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.creative_trips WHERE id=NEW.trip_id AND organizer_id=NEW.user_id) THEN RETURN NEW; END IF;
 IF EXISTS(SELECT 1 FROM public.creative_trip_invites WHERE trip_id=NEW.trip_id AND user_id=NEW.user_id AND status='accepted') THEN RETURN NEW; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.creative_trip_join_requests WHERE trip_id=NEW.trip_id AND user_id=NEW.user_id AND status='approved') THEN
  RAISE EXCEPTION 'Ask to join. The organizer approves new travelers';
 END IF;
 RETURN NEW;
END $$;

-- Private trips are listed only to their travelers and to people holding a pending invite.
CREATE OR REPLACE FUNCTION public.creative_trip_list(p_city text DEFAULT NULL,p_start date DEFAULT NULL,p_end date DEFAULT NULL) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY starts_on,id),'[]'::jsonb) FROM (
 SELECT t.id,t.city_key,t.city_label,t.title,t.starts_on,t.ends_on,t.capacity,t.notes,t.status,t.organizer_id,t.conversation_id,t.visibility,
 EXISTS(SELECT 1 FROM public.creative_trip_members WHERE trip_id=t.id AND user_id=auth.uid()) joined,
 EXISTS(SELECT 1 FROM public.creative_trip_invites WHERE trip_id=t.id AND user_id=auth.uid() AND status='pending') invited,
 (SELECT count(*) FROM public.creative_trip_members WHERE trip_id=t.id) member_count,
 (SELECT coalesce(jsonb_agg(jsonb_build_object('user_id',m.user_id,'display_name',coalesce(p.display_name,'Creative'))),'[]'::jsonb)
 FROM public.creative_trip_members m LEFT JOIN public.profiles_public p ON p.user_id=m.user_id WHERE m.trip_id=t.id) roster
 FROM public.creative_trips t WHERE auth.uid() IS NOT NULL
 AND (EXISTS(SELECT 1 FROM public.creative_trip_members WHERE trip_id=t.id AND user_id=auth.uid()) OR
 ((t.visibility='public' OR EXISTS(SELECT 1 FROM public.creative_trip_invites WHERE trip_id=t.id AND user_id=auth.uid() AND status='pending'))
 AND t.status='planning' AND t.starts_on>=current_date AND EXISTS(SELECT 1 FROM public.profiles_public p WHERE p.user_id=t.organizer_id AND p.access_status IS DISTINCT FROM 'banned' AND NOT coalesce(p.is_suspended,false)) AND NOT EXISTS(SELECT 1 FROM public.creative_trip_members WHERE trip_id=t.id AND public.either_blocked(auth.uid(),user_id))))
 AND (p_city IS NULL OR t.city_key=p_city) AND (p_start IS NULL OR t.ends_on>=p_start) AND (p_end IS NULL OR t.starts_on<=p_end)
 ORDER BY t.starts_on,t.id LIMIT 100
 ) x;
$$;

-- Same as 20261114171000, plus: a private trip takes no requests (invites only).
CREATE OR REPLACE FUNCTION public.creative_trip_request(p_trip uuid,p_note text DEFAULT '') RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE me uuid:=auth.uid(); t public.creative_trips%ROWTYPE; note text:=trim(coalesce(p_note,'')); prior text; who text;
BEGIN
 IF me IS NULL THEN RAISE EXCEPTION 'Sign in first'; END IF;
 IF length(note)>500 THEN RAISE EXCEPTION 'Keep the note under 500 characters'; END IF;
 IF note<>'' AND public.objectionable_text(note) THEN RAISE EXCEPTION 'That text is not allowed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE user_id=me AND onboarding_completed AND access_status IS DISTINCT FROM 'banned' AND NOT coalesce(is_suspended,false)) THEN RAISE EXCEPTION 'Your profile is not eligible to join trips'; END IF;
 SELECT * INTO t FROM public.creative_trips WHERE id=p_trip FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Trip not found'; END IF;
 IF EXISTS(SELECT 1 FROM public.creative_trip_members WHERE trip_id=p_trip AND user_id=me) THEN RETURN jsonb_build_object('status','member'); END IF;
 IF t.visibility='private' THEN RAISE EXCEPTION 'This trip is invite only'; END IF;
 IF EXISTS(SELECT 1 FROM public.creative_trip_members WHERE trip_id=p_trip AND public.either_blocked(me,user_id))
  OR NOT EXISTS(SELECT 1 FROM public.profiles_public WHERE user_id=t.organizer_id AND access_status IS DISTINCT FROM 'banned' AND NOT coalesce(is_suspended,false)) THEN
  RAISE EXCEPTION 'This trip is unavailable';
 END IF;
 IF t.status<>'planning' OR t.starts_on<current_date OR EXISTS(SELECT 1 FROM public.creative_trip_items WHERE trip_id=p_trip AND receipt_url IS NOT NULL) THEN
  RAISE EXCEPTION 'This trip is no longer accepting travelers';
 END IF;
 IF (SELECT count(*) FROM public.creative_trip_members WHERE trip_id=p_trip)>=t.capacity THEN RAISE EXCEPTION 'This trip is full'; END IF;
 SELECT status INTO prior FROM public.creative_trip_join_requests WHERE trip_id=p_trip AND user_id=me;
 IF prior='declined' THEN RETURN jsonb_build_object('status','declined'); END IF;
 INSERT INTO public.creative_trip_join_requests(trip_id,user_id,note) VALUES(p_trip,me,note)
 ON CONFLICT(trip_id,user_id) DO UPDATE SET note=excluded.note,updated_at=now();
 IF prior IS NULL THEN
  SELECT coalesce(nullif(trim(display_name),''),'A creative') INTO who FROM public.profiles WHERE user_id=me;
  INSERT INTO public.notifications(user_id,type,title,body,data)
  VALUES(t.organizer_id,'trip_request','Trip request',coalesce(who,'A creative')||' asked to join '||t.title||'.',jsonb_build_object('path','/travel?trip='||t.id,'trip_id',t.id,'user_id',me));
 END IF;
 RETURN jsonb_build_object('status','pending');
END $$;

-- Create with a visibility in one transaction, so a private trip is never listed publicly.
CREATE OR REPLACE FUNCTION public.creative_trip_create(p_data jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE snap jsonb; vis text:=coalesce(p_data->>'visibility','public');
BEGIN
 IF vis NOT IN ('public','private') THEN RAISE EXCEPTION 'Choose public or private'; END IF;
 snap:=public.creative_trip_action('create',NULL,p_data-'visibility');
 UPDATE public.creative_trips SET visibility=vis WHERE id=(snap->>'id')::uuid AND organizer_id=auth.uid() AND visibility<>vis;
 RETURN public.creative_trip_snapshot((snap->>'id')::uuid);
END $$;

CREATE OR REPLACE FUNCTION public.creative_trip_set_visibility(p_trip uuid,p_visibility text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE t public.creative_trips%ROWTYPE;
BEGIN
 IF p_visibility NOT IN ('public','private') THEN RAISE EXCEPTION 'Choose public or private'; END IF;
 SELECT * INTO t FROM public.creative_trips WHERE id=p_trip FOR UPDATE;
 IF NOT FOUND OR t.organizer_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Only the organizer can change who can join'; END IF;
 IF t.status IN ('cancelled','completed') THEN RAISE EXCEPTION 'This trip is closed'; END IF;
 UPDATE public.creative_trips SET visibility=p_visibility WHERE id=p_trip;
 INSERT INTO public.creative_trip_audit(trip_id,actor_id,action,revision,details) VALUES(p_trip,auth.uid(),'visibility',t.revision,jsonb_build_object('visibility',p_visibility));
 RETURN public.creative_trip_snapshot(p_trip);
END $$;

CREATE OR REPLACE FUNCTION public.creative_trip_invite(p_trip uuid,p_user uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE me uuid:=auth.uid(); t public.creative_trips%ROWTYPE; prior text; who text;
BEGIN
 SELECT * INTO t FROM public.creative_trips WHERE id=p_trip FOR UPDATE;
 IF me IS NULL OR NOT FOUND OR t.organizer_id IS DISTINCT FROM me THEN RAISE EXCEPTION 'Only the organizer can invite travelers'; END IF;
 IF p_user IS NULL OR p_user=me THEN RAISE EXCEPTION 'Choose someone to invite'; END IF;
 IF t.status<>'planning' OR t.starts_on<current_date OR EXISTS(SELECT 1 FROM public.creative_trip_items WHERE trip_id=p_trip AND receipt_url IS NOT NULL) THEN RAISE EXCEPTION 'This trip is no longer accepting travelers'; END IF;
 IF EXISTS(SELECT 1 FROM public.creative_trip_members WHERE trip_id=p_trip AND user_id=p_user) THEN RETURN jsonb_build_object('status','member'); END IF;
 IF (SELECT count(*) FROM public.creative_trip_members WHERE trip_id=p_trip)>=t.capacity THEN RAISE EXCEPTION 'This trip is full'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE user_id=p_user AND onboarding_completed AND access_status IS DISTINCT FROM 'banned' AND NOT coalesce(is_suspended,false))
  OR EXISTS(SELECT 1 FROM public.creative_trip_members WHERE trip_id=p_trip AND public.either_blocked(p_user,user_id)) THEN RAISE EXCEPTION 'This person cannot be invited'; END IF;
 SELECT status INTO prior FROM public.creative_trip_invites WHERE trip_id=p_trip AND user_id=p_user;
 IF prior='pending' THEN RETURN jsonb_build_object('status','pending'); END IF;
 IF prior='declined' THEN RAISE EXCEPTION 'They already passed on this trip'; END IF;
 IF (SELECT count(*) FROM public.creative_trip_invites WHERE trip_id=p_trip AND status='pending')>=50 THEN RAISE EXCEPTION 'Too many open invites'; END IF;
 INSERT INTO public.creative_trip_invites(trip_id,user_id,invited_by) VALUES(p_trip,p_user,me)
 ON CONFLICT(trip_id,user_id) DO UPDATE SET status='pending',invited_by=me,updated_at=now();
 SELECT coalesce(nullif(trim(display_name),''),'A creative') INTO who FROM public.profiles WHERE user_id=me;
 INSERT INTO public.notifications(user_id,type,title,body,data)
 VALUES(p_user,'trip_invite','Trip invite',coalesce(who,'A creative')||' invited you to '||t.title||'.',jsonb_build_object('path','/travel?trip='||t.id,'trip_id',t.id,'user_id',me));
 RETURN jsonb_build_object('status','pending');
END $$;

CREATE OR REPLACE FUNCTION public.creative_trip_invite_revoke(p_trip uuid,p_user uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.creative_trips WHERE id=p_trip AND organizer_id=auth.uid()) THEN RAISE EXCEPTION 'Only the organizer can cancel invites'; END IF;
 UPDATE public.creative_trip_invites SET status='revoked',updated_at=now() WHERE trip_id=p_trip AND user_id=p_user AND status='pending';
 RETURN jsonb_build_object('status','revoked');
END $$;

CREATE OR REPLACE FUNCTION public.creative_trip_invite_answer(p_trip uuid,p_accept boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE me uuid:=auth.uid(); t public.creative_trips%ROWTYPE; who text;
BEGIN
 IF me IS NULL THEN RAISE EXCEPTION 'Sign in first'; END IF;
 SELECT * INTO t FROM public.creative_trips WHERE id=p_trip FOR UPDATE;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM public.creative_trip_invites WHERE trip_id=p_trip AND user_id=me AND status='pending') THEN RAISE EXCEPTION 'Invite not found'; END IF;
 IF NOT coalesce(p_accept,false) THEN
  UPDATE public.creative_trip_invites SET status='declined',updated_at=now() WHERE trip_id=p_trip AND user_id=me;
  RETURN jsonb_build_object('status','declined');
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE user_id=me AND onboarding_completed AND access_status IS DISTINCT FROM 'banned' AND NOT coalesce(is_suspended,false)) THEN RAISE EXCEPTION 'Your profile is not eligible to join trips'; END IF;
 IF t.status<>'planning' OR t.starts_on<current_date OR EXISTS(SELECT 1 FROM public.creative_trip_items WHERE trip_id=p_trip AND receipt_url IS NOT NULL) THEN RAISE EXCEPTION 'This trip is no longer accepting travelers'; END IF;
 IF (SELECT count(*) FROM public.creative_trip_members WHERE trip_id=p_trip)>=t.capacity THEN RAISE EXCEPTION 'This trip is full'; END IF;
 IF EXISTS(SELECT 1 FROM public.creative_trip_members WHERE trip_id=p_trip AND public.either_blocked(me,user_id)) THEN RAISE EXCEPTION 'This trip is unavailable'; END IF;
 UPDATE public.creative_trip_invites SET status='accepted',updated_at=now() WHERE trip_id=p_trip AND user_id=me;
 INSERT INTO public.creative_trip_members(trip_id,user_id) VALUES(p_trip,me);
 INSERT INTO public.conversation_participants(conversation_id,user_id) VALUES(t.conversation_id,me) ON CONFLICT DO NOTHING;
 -- Same rule as approving a request: a new roster means new shares.
 UPDATE public.creative_trips SET revision=revision+1 WHERE id=p_trip RETURNING * INTO t;
 UPDATE public.creative_trip_members SET approved_revision=NULL,pledge_cents=0 WHERE trip_id=p_trip;
 INSERT INTO public.creative_trip_audit(trip_id,actor_id,action,revision) VALUES(p_trip,me,'accepted_invite',t.revision);
 SELECT coalesce(nullif(trim(display_name),''),'A creative') INTO who FROM public.profiles WHERE user_id=me;
 INSERT INTO public.notifications(user_id,type,title,body,data)
 VALUES(t.organizer_id,'trip_invite_accepted','Invite accepted',coalesce(who,'A creative')||' joined '||t.title||'.',jsonb_build_object('path','/travel?trip='||t.id,'trip_id',t.id,'user_id',me));
 RETURN public.creative_trip_snapshot(p_trip);
END $$;

-- Organizer: everyone invited to this trip. Anyone (p_trip NULL): my pending invites.
CREATE OR REPLACE FUNCTION public.creative_trip_invites_list(p_trip uuid DEFAULT NULL) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('trip_id',i.trip_id,'user_id',i.user_id,'status',i.status,'created_at',i.created_at,
  'display_name',coalesce(p.display_name,'Creative'),'avatar_url',p.avatar_url,'trip_title',t.title) ORDER BY i.created_at),'[]'::jsonb)
 FROM public.creative_trip_invites i JOIN public.creative_trips t ON t.id=i.trip_id LEFT JOIN public.profiles_public p ON p.user_id=i.user_id
 WHERE auth.uid() IS NOT NULL AND (
  (p_trip IS NOT NULL AND i.trip_id=p_trip AND t.organizer_id=auth.uid() AND i.status IN ('pending','declined'))
  OR (p_trip IS NULL AND i.user_id=auth.uid() AND i.status='pending'));
$$;

-- ---------------------------------------------------------------------------
-- 3. A role/title per chat member ("Chef"). Stored in project_role_name, which the chat
--    already shows next to sender names. Changes go through set_chat_role only.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.chat_trip_organizer(p_chat uuid, p_user uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT p_user IS NOT NULL AND EXISTS(
  SELECT 1 FROM public.conversations c JOIN public.creative_trips t
   ON t.conversation_id=c.id OR t.conversation_id=c.parent_conversation_id
  WHERE c.id=p_chat AND t.organizer_id=p_user);
$$;

CREATE OR REPLACE FUNCTION public.set_chat_role(p_conversation uuid,p_user uuid,p_title text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE me uuid:=auth.uid(); conv public.conversations%ROWTYPE; title text:=nullif(regexp_replace(trim(coalesce(p_title,'')),'\s+',' ','g'),''); boss boolean;
BEGIN
 IF me IS NULL THEN RAISE EXCEPTION 'Sign in first'; END IF;
 SELECT * INTO conv FROM public.conversations WHERE id=p_conversation;
 IF NOT FOUND OR conv.type<>'group' THEN RAISE EXCEPTION 'Roles are for group chats'; END IF;
 IF NOT public.is_conversation_participant(p_conversation,p_user) THEN RAISE EXCEPTION 'That person is not in this chat'; END IF;
 boss:=conv.created_by=me OR public.is_conversation_admin(p_conversation,me) OR public.chat_trip_organizer(p_conversation,me)
  OR (conv.project_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.projects WHERE id=conv.project_id AND creator_id=me));
 IF p_user<>me AND NOT boss THEN RAISE EXCEPTION 'You can only change your own role'; END IF;
 IF p_user=me AND NOT public.is_conversation_participant(p_conversation,me) THEN RAISE EXCEPTION 'Join this chat first'; END IF;
 IF title IS NOT NULL THEN
  IF length(title)>40 THEN RAISE EXCEPTION 'Keep your role under 40 characters'; END IF;
  IF public.objectionable_text(title) THEN RAISE EXCEPTION 'That text is not allowed'; END IF;
  -- Titles that read as authority are kept for the people who actually hold it.
  IF lower(title) IN ('owner','organizer','organiser','admin','administrator','moderator','host','ether','lcove','ether team','ether staff','support')
   AND NOT (conv.created_by=p_user OR public.chat_trip_organizer(p_conversation,p_user)
    OR (conv.project_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.projects WHERE id=conv.project_id AND creator_id=p_user))) THEN
   RAISE EXCEPTION 'Pick a role that describes what you do';
  END IF;
 END IF;
 UPDATE public.conversation_participants SET project_role_name=title WHERE conversation_id=p_conversation AND user_id=p_user;
 RETURN title;
END $$;

CREATE OR REPLACE FUNCTION public.guard_participant_title() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF NEW.project_role_name IS DISTINCT FROM OLD.project_role_name AND current_user IN ('authenticated','anon') THEN
  RAISE EXCEPTION 'Change roles from the chat members list' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_participant_title ON public.conversation_participants;
CREATE TRIGGER guard_participant_title BEFORE UPDATE OF project_role_name ON public.conversation_participants
 FOR EACH ROW EXECUTE FUNCTION public.guard_participant_title();

-- ---------------------------------------------------------------------------
-- 4. Trip sub chats. Same shape as project subgroups: a private group whose parent is the
--    trip's main chat. Travelers open them; members must be travelers; the organizer reads all.
-- ---------------------------------------------------------------------------
-- Copied from the live definition (20261115140000_item_invites) with one added branch for trips.
CREATE OR REPLACE FUNCTION public.enforce_project_conversation()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  parent public.conversations%ROWTYPE;
  trip public.creative_trips%ROWTYPE;
BEGIN
  IF NEW.project_id IS NULL AND NEW.parent_conversation_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.parent_conversation_id IS NULL
     AND NOT COALESCE(NEW.is_client_chat, false)
     AND current_setting('ether.project_chat_for', true) = NEW.project_id::text
     AND public.is_project_creator(NEW.project_id, NEW.created_by) THEN
    RETURN NEW;
  END IF;

  IF NEW.created_by IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Conversation creator must be the signed-in user';
  END IF;

  IF NEW.parent_conversation_id IS NOT NULL THEN
    SELECT * INTO parent FROM public.conversations WHERE id = NEW.parent_conversation_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Parent chat not found';
    END IF;
    IF parent.parent_conversation_id IS NOT NULL THEN
      RAISE EXCEPTION 'Subgroups cannot contain their own subgroups';
    END IF;
    SELECT * INTO trip FROM public.creative_trips WHERE conversation_id = parent.id;
    IF FOUND THEN
      IF NEW.project_id IS NOT NULL THEN
        RAISE EXCEPTION 'Trip sub chats stay on their trip';
      END IF;
      IF trip.status IN ('cancelled', 'completed') THEN
        RAISE EXCEPTION 'This trip is closed';
      END IF;
      IF NOT EXISTS (SELECT 1 FROM public.creative_trip_members m WHERE m.trip_id = trip.id AND m.user_id = auth.uid()) THEN
        RAISE EXCEPTION 'Only travelers on this trip can open a sub chat';
      END IF;
      IF (SELECT count(*) FROM public.conversations WHERE parent_conversation_id = parent.id) >= 20 THEN
        RAISE EXCEPTION 'This trip has 20 sub chats already';
      END IF;
      NEW.type := 'group';
      NEW.visibility := 'private';
      NEW.is_community_hub := false;
      NEW.join_requests_enabled := false;
      RETURN NEW;
    END IF;
    IF COALESCE(parent.is_client_chat, false) THEN
      RAISE EXCEPTION 'Subgroups belong to the main project chat';
    END IF;
    IF parent.project_id IS NULL OR NEW.project_id IS DISTINCT FROM parent.project_id THEN
      RAISE EXCEPTION 'Subgroup must stay on the same project';
    END IF;
    IF NOT (
      public.is_conversation_participant(parent.id, auth.uid())
      OR public.is_project_creator(parent.project_id, auth.uid())
    ) THEN
      RAISE EXCEPTION 'Only project members can open a subgroup';
    END IF;
    NEW.type := 'group';
    NEW.visibility := 'private';
    RETURN NEW;
  END IF;

  IF NOT public.is_project_creator(NEW.project_id, auth.uid()) THEN
    RAISE EXCEPTION 'Only the project owner can create the project chat';
  END IF;
  RETURN NEW;
END;
$function$;

-- A trip sub chat's members are always travelers on that trip.
CREATE OR REPLACE FUNCTION public.enforce_trip_subchat_member() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE tid uuid;
BEGIN
 SELECT t.id INTO tid FROM public.conversations c JOIN public.creative_trips t ON t.conversation_id=c.parent_conversation_id WHERE c.id=NEW.conversation_id;
 IF tid IS NULL THEN RETURN NEW; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.creative_trip_members WHERE trip_id=tid AND user_id=NEW.user_id) THEN
  RAISE EXCEPTION 'Sub chat members come from the trip';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS enforce_trip_subchat_member ON public.conversation_participants;
CREATE TRIGGER enforce_trip_subchat_member BEFORE INSERT OR UPDATE OF conversation_id, user_id ON public.conversation_participants
 FOR EACH ROW EXECUTE FUNCTION public.enforce_trip_subchat_member();

-- Leaving a trip (or being removed with an account) also leaves its sub chats.
CREATE OR REPLACE FUNCTION public.creative_trip_member_left() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 DELETE FROM public.conversation_participants cp USING public.conversations c, public.creative_trips t
 WHERE cp.conversation_id=c.id AND c.parent_conversation_id=t.conversation_id AND t.id=OLD.trip_id AND cp.user_id=OLD.user_id;
 UPDATE public.creative_trip_board SET claimed_by=NULL WHERE trip_id=OLD.trip_id AND claimed_by=OLD.user_id AND NOT done;
 RETURN OLD;
END $$;
DROP TRIGGER IF EXISTS creative_trip_member_left ON public.creative_trip_members;
CREATE TRIGGER creative_trip_member_left AFTER DELETE ON public.creative_trip_members
 FOR EACH ROW EXECUTE FUNCTION public.creative_trip_member_left();

-- Owner of a project, or organizer of a trip, reads every sub chat.
CREATE OR REPLACE FUNCTION public.can_read_conversation(p_conversation_id uuid, p_user_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT
    p_user_id IS NOT NULL
    AND p_user_id IS NOT DISTINCT FROM auth.uid()
    AND (
      public.is_conversation_participant(p_conversation_id, p_user_id)
      OR EXISTS (
        SELECT 1
        FROM public.conversations c
        JOIN public.projects p ON p.id = c.project_id
        WHERE c.id = p_conversation_id
          AND p.creator_id = p_user_id
      )
      OR EXISTS (
        SELECT 1
        FROM public.conversations c
        JOIN public.creative_trips t ON t.conversation_id = c.parent_conversation_id
        WHERE c.id = p_conversation_id
          AND t.organizer_id = p_user_id
      )
    );
$function$;

-- Restrictive: a trip chat or trip sub chat is readable only by current travelers.
CREATE OR REPLACE FUNCTION public.creative_can_read_chat(p_chat uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT CASE
  WHEN EXISTS(SELECT 1 FROM public.creative_trips WHERE conversation_id=p_chat) THEN
   EXISTS(SELECT 1 FROM public.creative_trips t JOIN public.creative_trip_members m ON m.trip_id=t.id WHERE t.conversation_id=p_chat AND m.user_id=auth.uid())
  WHEN EXISTS(SELECT 1 FROM public.conversations c JOIN public.creative_trips t ON t.conversation_id=c.parent_conversation_id WHERE c.id=p_chat) THEN
   EXISTS(SELECT 1 FROM public.conversations c JOIN public.creative_trips t ON t.conversation_id=c.parent_conversation_id
    JOIN public.creative_trip_members m ON m.trip_id=t.id WHERE c.id=p_chat AND m.user_id=auth.uid())
  ELSE true END;
$$;

-- The trip for a main chat or one of its sub chats (travelers only).
CREATE OR REPLACE FUNCTION public.creative_trip_for_chat(p_chat uuid) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT t.id FROM public.creative_trips t JOIN public.creative_trip_members m ON m.trip_id=t.id AND m.user_id=auth.uid()
 WHERE t.conversation_id=p_chat OR t.conversation_id=(SELECT parent_conversation_id FROM public.conversations WHERE id=p_chat)
 LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.creative_trip_subchat_create(p_trip uuid,p_name text,p_members uuid[]) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE me uuid:=auth.uid(); t public.creative_trips%ROWTYPE; name text:=regexp_replace(trim(coalesce(p_name,'')),'\s+',' ','g'); chat uuid; others uuid[];
BEGIN
 SELECT * INTO t FROM public.creative_trips WHERE id=p_trip;
 IF me IS NULL OR NOT FOUND OR NOT EXISTS(SELECT 1 FROM public.creative_trip_members WHERE trip_id=p_trip AND user_id=me) THEN RAISE EXCEPTION 'Only travelers on this trip can open a sub chat'; END IF;
 IF length(name) NOT BETWEEN 1 AND 60 THEN RAISE EXCEPTION 'Name the sub chat (up to 60 characters)'; END IF;
 IF public.objectionable_text(name) THEN RAISE EXCEPTION 'That text is not allowed'; END IF;
 SELECT coalesce(array_agg(DISTINCT u),'{}') INTO others FROM unnest(coalesce(p_members,'{}')) u WHERE u IS NOT NULL AND u<>me;
 IF cardinality(others)<1 THEN RAISE EXCEPTION 'Pick at least one other traveler'; END IF;
 IF EXISTS(SELECT 1 FROM unnest(others) u WHERE NOT EXISTS(SELECT 1 FROM public.creative_trip_members WHERE trip_id=p_trip AND user_id=u)) THEN RAISE EXCEPTION 'Sub chat members come from the trip'; END IF;
 INSERT INTO public.conversations(type,name,created_by,parent_conversation_id,visibility) VALUES('group',name,me,t.conversation_id,'private') RETURNING id INTO chat;
 INSERT INTO public.conversation_participants(conversation_id,user_id,role,project_role_name)
 SELECT chat,u,CASE WHEN u=me THEN 'owner'::public.group_member_role ELSE 'member'::public.group_member_role END,
  (SELECT project_role_name FROM public.conversation_participants WHERE conversation_id=t.conversation_id AND user_id=u)
 FROM unnest(array_append(others,me)) u;
 RETURN chat;
END $$;

CREATE OR REPLACE FUNCTION public.creative_trip_subchat_add(p_chat uuid,p_members uuid[]) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE me uuid:=auth.uid(); c public.conversations%ROWTYPE; t public.creative_trips%ROWTYPE; n integer;
BEGIN
 SELECT * INTO c FROM public.conversations WHERE id=p_chat;
 SELECT * INTO t FROM public.creative_trips WHERE conversation_id=c.parent_conversation_id;
 IF me IS NULL OR t.id IS NULL THEN RAISE EXCEPTION 'Sub chat not found'; END IF;
 IF NOT (c.created_by=me OR t.organizer_id=me OR public.is_conversation_admin(p_chat,me)) THEN RAISE EXCEPTION 'Only whoever opened this sub chat or the organizer can add people'; END IF;
 IF EXISTS(SELECT 1 FROM unnest(coalesce(p_members,'{}')) u WHERE NOT EXISTS(SELECT 1 FROM public.creative_trip_members WHERE trip_id=t.id AND user_id=u)) THEN RAISE EXCEPTION 'Sub chat members come from the trip'; END IF;
 INSERT INTO public.conversation_participants(conversation_id,user_id,role,project_role_name)
 SELECT p_chat,u,'member'::public.group_member_role,(SELECT project_role_name FROM public.conversation_participants WHERE conversation_id=t.conversation_id AND user_id=u)
 FROM (SELECT DISTINCT u FROM unnest(coalesce(p_members,'{}')) u WHERE u IS NOT NULL) x
 ON CONFLICT DO NOTHING;
 GET DIAGNOSTICS n = ROW_COUNT;
 RETURN n;
END $$;

-- Sub chats of a trip. The organizer sees every one; other travelers see the ones they are in.
CREATE OR REPLACE FUNCTION public.creative_trip_subchats(p_trip uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object(
  'id',c.id,'name',c.name,'created_by',c.created_by,'created_at',c.created_at,
  'is_member',EXISTS(SELECT 1 FROM public.conversation_participants WHERE conversation_id=c.id AND user_id=auth.uid()),
  'members',(SELECT coalesce(jsonb_agg(jsonb_build_object('user_id',cp.user_id,'display_name',coalesce(p.display_name,'Creative'),'role',cp.project_role_name) ORDER BY cp.joined_at),'[]'::jsonb)
   FROM public.conversation_participants cp LEFT JOIN public.profiles_public p ON p.user_id=cp.user_id WHERE cp.conversation_id=c.id),
  'open_tasks',(SELECT count(*) FROM public.creative_trip_board b WHERE b.subchat_id=c.id AND NOT b.done),
  'done_tasks',(SELECT count(*) FROM public.creative_trip_board b WHERE b.subchat_id=c.id AND b.done)
 ) ORDER BY c.created_at),'[]'::jsonb)
 FROM public.creative_trips t JOIN public.conversations c ON c.parent_conversation_id=t.conversation_id
 WHERE t.id=p_trip AND EXISTS(SELECT 1 FROM public.creative_trip_members WHERE trip_id=t.id AND user_id=auth.uid())
  AND (t.organizer_id=auth.uid() OR EXISTS(SELECT 1 FROM public.conversation_participants WHERE conversation_id=c.id AND user_id=auth.uid()));
$$;

-- ---------------------------------------------------------------------------
-- 5. Tasks and supplies: travelers claim items ("I'll do it"), and finishing a task or a
--    shopping item posts one line to the trip's main chat.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.creative_trip_board_claims() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE me uuid:=auth.uid(); boss boolean;
BEGIN
 IF me IS NULL THEN RETURN NEW; END IF; -- service role and definer jobs
 boss:=EXISTS(SELECT 1 FROM public.creative_trips WHERE id=NEW.trip_id AND organizer_id=me);
 IF TG_OP='INSERT' THEN
  IF NEW.claimed_by IS NOT NULL AND NEW.claimed_by<>me THEN RAISE EXCEPTION 'You can only claim things for yourself'; END IF;
  NEW.completed_by:=CASE WHEN NEW.done THEN me END;
  NEW.completed_at:=CASE WHEN NEW.done THEN now() END;
  IF NEW.subchat_id IS NOT NULL AND NOT EXISTS(
   SELECT 1 FROM public.conversations c JOIN public.creative_trips t ON t.conversation_id=c.parent_conversation_id
   WHERE c.id=NEW.subchat_id AND t.id=NEW.trip_id AND (boss OR public.is_conversation_participant(c.id,me))) THEN
   RAISE EXCEPTION 'Add tasks to a sub chat you are in';
  END IF;
  RETURN NEW;
 END IF;
 IF NEW.subchat_id IS DISTINCT FROM OLD.subchat_id OR NEW.trip_id<>OLD.trip_id OR NEW.kind<>OLD.kind OR NEW.created_by IS DISTINCT FROM OLD.created_by THEN
  RAISE EXCEPTION 'That cannot be changed';
 END IF;
 IF NEW.claimed_by IS DISTINCT FROM OLD.claimed_by THEN
  IF NEW.claimed_by IS NOT NULL AND (NEW.claimed_by<>me OR OLD.claimed_by IS NOT NULL) THEN RAISE EXCEPTION 'Someone already has this'; END IF;
  IF NEW.claimed_by IS NULL AND OLD.claimed_by<>me AND NOT boss THEN RAISE EXCEPTION 'Only they or the organizer can drop it'; END IF;
 END IF;
 IF NEW.done IS DISTINCT FROM OLD.done THEN
  IF OLD.claimed_by IS NOT NULL AND OLD.claimed_by<>me AND NOT boss THEN RAISE EXCEPTION 'Only whoever claimed it or the organizer can mark it'; END IF;
  NEW.completed_by:=CASE WHEN NEW.done THEN me END;
  NEW.completed_at:=CASE WHEN NEW.done THEN now() END;
 ELSE
  NEW.completed_by:=OLD.completed_by;
  NEW.completed_at:=OLD.completed_at;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS creative_trip_board_claims ON public.creative_trip_board;
CREATE TRIGGER creative_trip_board_claims BEFORE INSERT OR UPDATE ON public.creative_trip_board
 FOR EACH ROW EXECUTE FUNCTION public.creative_trip_board_claims();

CREATE OR REPLACE FUNCTION public.creative_trip_board_announce() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE chat uuid; who text; sub text; line text;
BEGIN
 IF NOT NEW.done OR OLD.done OR NEW.kind NOT IN ('task','shopping') OR NEW.completed_by IS NULL THEN RETURN NEW; END IF;
 SELECT conversation_id INTO chat FROM public.creative_trips WHERE id=NEW.trip_id;
 IF chat IS NULL OR NOT public.is_conversation_participant(chat,NEW.completed_by) THEN RETURN NEW; END IF;
 SELECT name INTO sub FROM public.conversations WHERE id=NEW.subchat_id;
 line:=CASE WHEN NEW.kind='task' THEN 'Task done: ' ELSE 'Got it: ' END||NEW.title||CASE WHEN sub IS NOT NULL THEN ' ('||sub||')' ELSE '' END;
 BEGIN
  INSERT INTO public.messages(conversation_id,sender_id,content) VALUES(chat,NEW.completed_by,left(line,500));
 EXCEPTION WHEN OTHERS THEN
  -- The tick still counts if the chat line cannot be posted (for example a block inside the chat).
  NULL;
 END;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS creative_trip_board_announce ON public.creative_trip_board;
CREATE TRIGGER creative_trip_board_announce AFTER UPDATE OF done ON public.creative_trip_board
 FOR EACH ROW EXECUTE FUNCTION public.creative_trip_board_announce();

-- ---------------------------------------------------------------------------
-- Grants. Trigger functions are not callable by members; RPCs are, explicitly.
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.creative_trip_member_gate(), public.guard_participant_title(), public.enforce_trip_subchat_member(),
 public.creative_trip_member_left(), public.creative_trip_board_claims(), public.creative_trip_board_announce(),
 public.enforce_project_conversation() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enforce_project_conversation() TO service_role;
REVOKE ALL ON FUNCTION public.creative_trip_list(text,date,date), public.creative_trip_request(uuid,text), public.creative_trip_create(jsonb),
 public.creative_trip_set_visibility(uuid,text), public.creative_trip_invite(uuid,uuid), public.creative_trip_invite_revoke(uuid,uuid),
 public.creative_trip_invite_answer(uuid,boolean), public.creative_trip_invites_list(uuid), public.chat_trip_organizer(uuid,uuid),
 public.set_chat_role(uuid,uuid,text), public.creative_trip_for_chat(uuid), public.creative_trip_subchat_create(uuid,text,uuid[]),
 public.creative_trip_subchat_add(uuid,uuid[]), public.creative_trip_subchats(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.creative_trip_list(text,date,date), public.creative_trip_request(uuid,text), public.creative_trip_create(jsonb),
 public.creative_trip_set_visibility(uuid,text), public.creative_trip_invite(uuid,uuid), public.creative_trip_invite_revoke(uuid,uuid),
 public.creative_trip_invite_answer(uuid,boolean), public.creative_trip_invites_list(uuid), public.chat_trip_organizer(uuid,uuid),
 public.set_chat_role(uuid,uuid,text), public.creative_trip_for_chat(uuid), public.creative_trip_subchat_create(uuid,text,uuid[]),
 public.creative_trip_subchat_add(uuid,uuid[]), public.creative_trip_subchats(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.can_read_conversation(uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.can_read_conversation(uuid,uuid) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.creative_can_read_chat(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.creative_can_read_chat(uuid) TO authenticated, anon, service_role;

COMMIT;
