-- Rollback for 20261130200000_trip_privacy_roles_subchats.sql.
-- Restores the function bodies that were live before it (copied from staging on 2026-11-30, the
-- same as the 20261114* / 20261115140000 migrations), and drops what it added.
-- Data loss on rollback: trip visibility (all trips become public again), invites, task items,
-- claims and completion stamps on the board. Chat roles stay (they were already a column).
-- Trip sub chats stay as ordinary private groups for their members; the organizer loses read access.
BEGIN;
DROP TRIGGER IF EXISTS creative_trip_board_announce ON public.creative_trip_board;
DROP TRIGGER IF EXISTS creative_trip_board_claims ON public.creative_trip_board;
DROP TRIGGER IF EXISTS creative_trip_member_left ON public.creative_trip_members;
DROP TRIGGER IF EXISTS enforce_trip_subchat_member ON public.conversation_participants;
DROP TRIGGER IF EXISTS guard_participant_title ON public.conversation_participants;
DROP FUNCTION IF EXISTS public.creative_trip_board_announce();
DROP FUNCTION IF EXISTS public.creative_trip_board_claims();
DROP FUNCTION IF EXISTS public.creative_trip_member_left();
DROP FUNCTION IF EXISTS public.enforce_trip_subchat_member();
DROP FUNCTION IF EXISTS public.guard_participant_title();
DROP FUNCTION IF EXISTS public.set_chat_role(uuid,uuid,text);
DROP FUNCTION IF EXISTS public.chat_trip_organizer(uuid,uuid);
DROP FUNCTION IF EXISTS public.creative_trip_subchats(uuid);
DROP FUNCTION IF EXISTS public.creative_trip_subchat_add(uuid,uuid[]);
DROP FUNCTION IF EXISTS public.creative_trip_subchat_create(uuid,text,uuid[]);
DROP FUNCTION IF EXISTS public.creative_trip_invites_list(uuid);
DROP FUNCTION IF EXISTS public.creative_trip_invite_answer(uuid,boolean);
DROP FUNCTION IF EXISTS public.creative_trip_invite_revoke(uuid,uuid);
DROP FUNCTION IF EXISTS public.creative_trip_invite(uuid,uuid);
DROP FUNCTION IF EXISTS public.creative_trip_set_visibility(uuid,text);
DROP FUNCTION IF EXISTS public.creative_trip_create(jsonb);

CREATE OR REPLACE FUNCTION public.creative_trip_member_gate()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 IF EXISTS(SELECT 1 FROM public.creative_trips WHERE id=NEW.trip_id AND organizer_id=NEW.user_id) THEN RETURN NEW; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.creative_trip_join_requests WHERE trip_id=NEW.trip_id AND user_id=NEW.user_id AND status='approved') THEN
  RAISE EXCEPTION 'Ask to join. The organizer approves new travelers';
 END IF;
 RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.creative_trip_list(p_city text DEFAULT NULL::text, p_start date DEFAULT NULL::date, p_end date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY starts_on,id),'[]'::jsonb) FROM (
 SELECT t.id,t.city_key,t.city_label,t.title,t.starts_on,t.ends_on,t.capacity,t.notes,t.status,t.organizer_id,t.conversation_id,
 EXISTS(SELECT 1 FROM public.creative_trip_members WHERE trip_id=t.id AND user_id=auth.uid()) joined,
 (SELECT count(*) FROM public.creative_trip_members WHERE trip_id=t.id) member_count,
 (SELECT coalesce(jsonb_agg(jsonb_build_object('user_id',m.user_id,'display_name',coalesce(p.display_name,'Creative'))),'[]'::jsonb)
 FROM public.creative_trip_members m LEFT JOIN public.profiles_public p ON p.user_id=m.user_id WHERE m.trip_id=t.id) roster
 FROM public.creative_trips t WHERE auth.uid() IS NOT NULL
 AND (EXISTS(SELECT 1 FROM public.creative_trip_members WHERE trip_id=t.id AND user_id=auth.uid()) OR
 (t.status='planning' AND t.starts_on>=current_date AND EXISTS(SELECT 1 FROM public.profiles_public p WHERE p.user_id=t.organizer_id AND p.access_status IS DISTINCT FROM 'banned' AND NOT coalesce(p.is_suspended,false)) AND NOT EXISTS(SELECT 1 FROM public.creative_trip_members WHERE trip_id=t.id AND public.either_blocked(auth.uid(),user_id))))
 AND (p_city IS NULL OR t.city_key=p_city) AND (p_start IS NULL OR t.ends_on>=p_start) AND (p_end IS NULL OR t.starts_on<=p_end)
 ORDER BY t.starts_on,t.id LIMIT 100
 ) x;
$function$;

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
 IF EXISTS(SELECT 1 FROM public.creative_trip_members WHERE trip_id=p_trip AND public.either_blocked(me,user_id))
  OR NOT EXISTS(SELECT 1 FROM public.profiles_public WHERE user_id=t.organizer_id AND access_status IS DISTINCT FROM 'banned' AND NOT coalesce(is_suspended,false)) THEN
  RAISE EXCEPTION 'This trip is unavailable';
 END IF;
 IF t.status<>'planning' OR t.starts_on<current_date OR EXISTS(SELECT 1 FROM public.creative_trip_items WHERE trip_id=p_trip AND receipt_url IS NOT NULL) THEN
  RAISE EXCEPTION 'This trip is no longer accepting travelers';
 END IF;
 IF (SELECT count(*) FROM public.creative_trip_members WHERE trip_id=p_trip)>=t.capacity THEN RAISE EXCEPTION 'This trip is full'; END IF;
 SELECT status INTO prior FROM public.creative_trip_join_requests WHERE trip_id=p_trip AND user_id=me;
 -- A declined request stays declined; asking again does not re-notify the organizer.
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


CREATE OR REPLACE FUNCTION public.enforce_project_conversation()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  parent public.conversations%ROWTYPE;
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

CREATE OR REPLACE FUNCTION public.can_read_conversation(p_conversation_id uuid, p_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    );
$function$;

CREATE OR REPLACE FUNCTION public.creative_can_read_chat(p_chat uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT NOT EXISTS(SELECT 1 FROM public.creative_trips WHERE conversation_id=p_chat)
 OR EXISTS(SELECT 1 FROM public.creative_trips t JOIN public.creative_trip_members m ON m.trip_id=t.id WHERE t.conversation_id=p_chat AND m.user_id=auth.uid());
$function$;

CREATE OR REPLACE FUNCTION public.creative_trip_for_chat(p_chat uuid)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT t.id FROM public.creative_trips t JOIN public.creative_trip_members m ON m.trip_id=t.id AND m.user_id=auth.uid() WHERE t.conversation_id=p_chat;
$function$;

DROP TABLE IF EXISTS public.creative_trip_invites;
DELETE FROM public.creative_trip_board WHERE kind='task';
ALTER TABLE public.creative_trip_board DROP CONSTRAINT IF EXISTS creative_trip_board_subchat_task;
ALTER TABLE public.creative_trip_board DROP CONSTRAINT IF EXISTS creative_trip_board_kind_check;
ALTER TABLE public.creative_trip_board ADD CONSTRAINT creative_trip_board_kind_check CHECK (kind IN ('stop','photo','packing','shopping'));
DROP INDEX IF EXISTS public.creative_trip_board_subchat;
REVOKE UPDATE(claimed_by) ON public.creative_trip_board FROM authenticated;
ALTER TABLE public.creative_trip_board DROP COLUMN IF EXISTS subchat_id, DROP COLUMN IF EXISTS completed_at, DROP COLUMN IF EXISTS completed_by, DROP COLUMN IF EXISTS claimed_by;
ALTER TABLE public.creative_trips DROP CONSTRAINT IF EXISTS creative_trips_visibility_check;
ALTER TABLE public.creative_trips DROP COLUMN IF EXISTS visibility;

REVOKE ALL ON FUNCTION public.creative_trip_member_gate(), public.enforce_project_conversation() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enforce_project_conversation() TO service_role;
REVOKE ALL ON FUNCTION public.creative_trip_list(text,date,date), public.creative_trip_request(uuid,text), public.creative_trip_for_chat(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.creative_trip_list(text,date,date), public.creative_trip_request(uuid,text), public.creative_trip_for_chat(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.can_read_conversation(uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.can_read_conversation(uuid,uuid) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.creative_can_read_chat(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.creative_can_read_chat(uuid) TO authenticated, anon;
COMMIT;
