-- Rollback for 20261130230000_trip_subchat_remove_and_task_push.sql.
-- Drops sub chat removal and task-done notices, and puts creative_trip_board_claims back to its
-- 20261130200000 body. People already removed from a sub chat stay removed; trip_task notices
-- already delivered stay in people's notification lists (they are ordinary rows).
BEGIN;
DROP TRIGGER IF EXISTS creative_trip_board_notify ON public.creative_trip_board;
DROP TRIGGER IF EXISTS creative_trip_subchat_member_left ON public.conversation_participants;
DROP FUNCTION IF EXISTS public.creative_trip_board_notify();
DROP FUNCTION IF EXISTS public.creative_trip_subchat_member_left();
DROP FUNCTION IF EXISTS public.creative_trip_task_push_targets(uuid);
DROP FUNCTION IF EXISTS public.creative_trip_task_recipients(uuid);
DROP FUNCTION IF EXISTS public.creative_trip_subchat_remove(uuid,uuid);

-- creative_trip_board_claims exactly as in 20261130200000.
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
REVOKE ALL ON FUNCTION public.creative_trip_board_claims() FROM PUBLIC, anon, authenticated;
COMMIT;
