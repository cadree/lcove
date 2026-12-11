-- EE-48 follow-up: remove people from a trip sub chat, and tell people when a task or supply is done.
--
-- 1. creative_trip_subchat_remove: whoever opened the sub chat and the trip organizer can remove a
--    member; anyone can remove themselves. Reading a sub chat needs a participant row (or being the
--    organizer), so removal takes away read access at once. Leaving a sub chat by any route (this RPC
--    or the app's own "leave group" delete) releases that person's open claims in that sub chat.
-- 2. Task-done notices: when a task or supply on the trip board is marked done, the trip organizer
--    plus the people it concerns (that sub chat's members, or every traveler for a main-board item)
--    get an in-app notice (type trip_task). The person who finished it is never notified. Message
--    preferences are respected (messages_enabled=false: nothing); a muted chat keeps the in-app notice
--    but no push. The app then asks the existing send-push-notification function to push each
--    recipient that creative_trip_task_push_targets returns; that function re-checks the stored notice.
--
-- Re-runnable. Rollback: supabase/rollbacks/20261130230000_trip_subchat_remove_and_task_push.down.sql
BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Removing someone from a sub chat
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.creative_trip_subchat_remove(p_chat uuid, p_user uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE me uuid:=auth.uid(); c public.conversations%ROWTYPE; t public.creative_trips%ROWTYPE;
BEGIN
 SELECT * INTO c FROM public.conversations WHERE id=p_chat;
 SELECT * INTO t FROM public.creative_trips WHERE conversation_id=c.parent_conversation_id;
 IF me IS NULL OR p_user IS NULL OR c.id IS NULL OR t.id IS NULL THEN RAISE EXCEPTION 'Sub chat not found'; END IF;
 IF NOT (p_user=me OR c.created_by=me OR t.organizer_id=me) THEN
  RAISE EXCEPTION 'Only whoever opened this sub chat or the organizer can remove people';
 END IF;
 -- The organizer can remove anyone; the opener can't remove the organizer.
 IF p_user<>me AND p_user=t.organizer_id THEN RAISE EXCEPTION 'The organizer can only leave on their own'; END IF;
 DELETE FROM public.conversation_participants WHERE conversation_id=p_chat AND user_id=p_user;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','not_member'); END IF;
 RETURN jsonb_build_object('status', CASE WHEN p_user=me THEN 'left' ELSE 'removed' END);
END $$;

-- Leaving a trip sub chat (any route) frees that person's open claims on its tasks.
CREATE OR REPLACE FUNCTION public.creative_trip_subchat_member_left() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.conversations c JOIN public.creative_trips t ON t.conversation_id=c.parent_conversation_id WHERE c.id=OLD.conversation_id) THEN
  UPDATE public.creative_trip_board SET claimed_by=NULL WHERE subchat_id=OLD.conversation_id AND claimed_by=OLD.user_id AND NOT done;
 END IF;
 RETURN OLD;
END $$;
DROP TRIGGER IF EXISTS creative_trip_subchat_member_left ON public.conversation_participants;
CREATE TRIGGER creative_trip_subchat_member_left AFTER DELETE ON public.conversation_participants
 FOR EACH ROW EXECUTE FUNCTION public.creative_trip_subchat_member_left();

-- Same as 20261130200000, plus: a release made by a trigger (leaving a trip or a sub chat) may clear
-- someone else's open claim and nothing else.
CREATE OR REPLACE FUNCTION public.creative_trip_board_claims() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE me uuid:=auth.uid(); boss boolean;
BEGIN
 IF me IS NULL THEN RETURN NEW; END IF; -- service role and definer jobs
 IF TG_OP='UPDATE' AND pg_trigger_depth()>1 AND NEW.claimed_by IS NULL AND OLD.claimed_by IS NOT NULL AND NOT OLD.done
  AND (to_jsonb(NEW)-'claimed_by')=(to_jsonb(OLD)-'claimed_by') THEN
  RETURN NEW;
 END IF;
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

-- ---------------------------------------------------------------------------
-- 2. Task-done notices
-- ---------------------------------------------------------------------------
-- Who hears about a finished item: the organizer, plus that sub chat's members (sub chat task) or every
-- traveler (main board), minus whoever finished it and anyone who turned message notices off.
-- push=false when the person muted the chat the item belongs to (organizer outside a sub chat: the main chat).
CREATE OR REPLACE FUNCTION public.creative_trip_task_recipients(p_item uuid)
RETURNS TABLE(user_id uuid, push boolean) LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 WITH b AS (SELECT b.*, t.organizer_id, t.conversation_id main FROM public.creative_trip_board b JOIN public.creative_trips t ON t.id=b.trip_id WHERE b.id=p_item),
 people AS (
  SELECT b.organizer_id u FROM b
  UNION SELECT m.user_id FROM b JOIN public.creative_trip_members m ON m.trip_id=b.trip_id WHERE b.subchat_id IS NULL
  UNION SELECT cp.user_id FROM b JOIN public.conversation_participants cp ON cp.conversation_id=b.subchat_id
 )
 SELECT p.u, NOT coalesce(
   (SELECT cp.is_muted FROM public.conversation_participants cp WHERE cp.user_id=p.u AND cp.conversation_id=coalesce(b.subchat_id,b.main)),
   (SELECT cp.is_muted FROM public.conversation_participants cp WHERE cp.user_id=p.u AND cp.conversation_id=b.main),
   false)
 FROM people p CROSS JOIN b
 WHERE p.u IS NOT NULL AND p.u IS DISTINCT FROM b.completed_by
  AND EXISTS(SELECT 1 FROM public.creative_trip_members m WHERE m.trip_id=b.trip_id AND m.user_id=p.u)
  AND NOT EXISTS(SELECT 1 FROM public.notification_preferences np WHERE np.user_id=p.u AND np.messages_enabled=false)
  AND NOT public.either_blocked(p.u,b.completed_by);
$$;

CREATE OR REPLACE FUNCTION public.creative_trip_board_notify() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE who text; trip_title text; sub text; head text; chat uuid;
BEGIN
 IF NOT NEW.done OR OLD.done OR NEW.kind NOT IN ('task','shopping') OR NEW.completed_by IS NULL THEN RETURN NEW; END IF;
 BEGIN
  SELECT coalesce(nullif(trim(display_name),''),'A traveler') INTO who FROM public.profiles WHERE user_id=NEW.completed_by;
  SELECT title, conversation_id INTO trip_title, chat FROM public.creative_trips WHERE id=NEW.trip_id;
  SELECT name INTO sub FROM public.conversations WHERE id=NEW.subchat_id;
  head:=CASE WHEN NEW.kind='task' THEN 'Task done' ELSE 'Supply covered' END;
  INSERT INTO public.notifications(user_id,type,title,body,data)
  SELECT r.user_id,'trip_task',left(head||' · '||coalesce(trip_title,'Trip'),120),
   left(coalesce(who,'A traveler')||CASE WHEN NEW.kind='task' THEN ' finished: ' ELSE ' has: ' END||NEW.title||CASE WHEN sub IS NOT NULL THEN ' ('||sub||')' ELSE '' END,200),
   jsonb_build_object('trip_id',NEW.trip_id,'item_id',NEW.id,'kind',NEW.kind,'completed_by',NEW.completed_by,
    'conversation_id',coalesce(NEW.subchat_id,chat),'push',r.push)
  FROM public.creative_trip_task_recipients(NEW.id) r
  -- One notice per item and person per hour, so ticking on and off doesn't spam.
  WHERE NOT EXISTS(SELECT 1 FROM public.notifications n WHERE n.user_id=r.user_id AND n.type='trip_task'
   AND n.data->>'item_id'=NEW.id::text AND n.created_at>now()-interval '1 hour');
 EXCEPTION WHEN OTHERS THEN
  NULL; -- The tick still counts if a notice can't be written.
 END;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS creative_trip_board_notify ON public.creative_trip_board;
CREATE TRIGGER creative_trip_board_notify AFTER UPDATE OF done ON public.creative_trip_board
 FOR EACH ROW EXECUTE FUNCTION public.creative_trip_board_notify();

-- Who the app should push for an item the caller just finished (15 minutes), from the stored notices.
CREATE OR REPLACE FUNCTION public.creative_trip_task_push_targets(p_item uuid) RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(array_agg(DISTINCT n.user_id),'{}')
 FROM public.creative_trip_board b
 JOIN public.notifications n ON n.type='trip_task' AND n.data->>'item_id'=b.id::text AND n.data->>'push'='true'
  AND n.data->>'completed_by'=b.completed_by::text AND n.created_at>now()-interval '15 minutes'
 WHERE b.id=p_item AND b.done AND b.completed_by=auth.uid() AND b.completed_at>now()-interval '15 minutes';
$$;

-- ---------------------------------------------------------------------------
-- Grants (explicit; new functions are not executable by default on ether-prod).
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.creative_trip_subchat_member_left(), public.creative_trip_board_claims(),
 public.creative_trip_board_notify(), public.creative_trip_task_recipients(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.creative_trip_task_recipients(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.creative_trip_subchat_remove(uuid,uuid), public.creative_trip_task_push_targets(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.creative_trip_subchat_remove(uuid,uuid), public.creative_trip_task_push_targets(uuid) TO authenticated, service_role;

COMMIT;
