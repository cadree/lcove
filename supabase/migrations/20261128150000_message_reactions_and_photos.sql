-- Chat: emoji reactions on messages, and up to 10 photos in one message.
-- Rollback: supabase/rollbacks/20261128150000_message_reactions_and_photos.down.sql
--
-- Reactions. One row per member, message and emoji (a member can leave several
-- different emoji on one message, each once). A member sees a reaction only when
-- they can see the message itself (the messages policies, including the creative
-- trip and pending-access gates, apply inside the EXISTS) and neither side has
-- blocked the other. Only a participant who can still post in the chat can react,
-- only to a live message. Members remove only their own reactions. The chat id is
-- copied from the message by a trigger, so realtime can filter on it and nobody
-- can file a reaction under another chat.
--
-- Photos. messages.media_urls holds every photo of a multi-photo message, in order.
-- media_url stays the first photo, so older app builds, push previews, the
-- subgroup share and the takedown sweep keep working with one photo. Unsend now
-- also empties media_urls.
BEGIN;

CREATE TABLE IF NOT EXISTS public.message_reactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id uuid NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  emoji text NOT NULL CHECK (emoji IN ('❤️', '👍', '😂', '😮', '😢', '🔥')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT message_reactions_once UNIQUE (message_id, user_id, emoji)
);
CREATE INDEX IF NOT EXISTS message_reactions_conversation_idx ON public.message_reactions(conversation_id);
CREATE INDEX IF NOT EXISTS message_reactions_user_idx ON public.message_reactions(user_id);

CREATE OR REPLACE FUNCTION public.message_reaction_fill_chat()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  SELECT m.conversation_id INTO NEW.conversation_id FROM public.messages m WHERE m.id = NEW.message_id;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.message_reaction_fill_chat() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS message_reaction_fill_chat ON public.message_reactions;
CREATE TRIGGER message_reaction_fill_chat BEFORE INSERT ON public.message_reactions
  FOR EACH ROW EXECUTE FUNCTION public.message_reaction_fill_chat();

ALTER TABLE public.message_reactions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.message_reactions FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.message_reactions TO authenticated;
GRANT INSERT (message_id, user_id, emoji) ON public.message_reactions TO authenticated;
GRANT ALL ON public.message_reactions TO service_role;

DROP POLICY IF EXISTS "Members see reactions on messages they can see" ON public.message_reactions;
CREATE POLICY "Members see reactions on messages they can see" ON public.message_reactions
  FOR SELECT TO authenticated USING (
    EXISTS (SELECT 1 FROM public.messages m WHERE m.id = message_reactions.message_id)
    AND NOT public.either_blocked((SELECT auth.uid()), user_id));
DROP POLICY IF EXISTS "Participants react to live messages" ON public.message_reactions;
CREATE POLICY "Participants react to live messages" ON public.message_reactions
  FOR INSERT TO authenticated WITH CHECK (
    user_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.messages m
      WHERE m.id = message_reactions.message_id
        AND m.conversation_id = message_reactions.conversation_id
        AND m.deleted_at IS NULL
        AND public.is_conversation_participant(m.conversation_id, (SELECT auth.uid()))
        AND NOT public.sender_blocked_in_conversation(m.conversation_id, (SELECT auth.uid()))));
DROP POLICY IF EXISTS "Members remove their own reactions" ON public.message_reactions;
CREATE POLICY "Members remove their own reactions" ON public.message_reactions
  FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));
-- Same gate every other RLS table carries (20261116091000_pending_member_access).
DROP POLICY IF EXISTS ether_pending_access ON public.message_reactions;
CREATE POLICY ether_pending_access ON public.message_reactions AS RESTRICTIVE
  FOR ALL TO authenticated
  USING ((SELECT public.ether_member_approved()))
  WITH CHECK ((SELECT public.ether_member_approved()));

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.message_reactions;
EXCEPTION
  WHEN duplicate_object THEN NULL;
  WHEN undefined_object THEN RAISE NOTICE 'skipped adding message_reactions to supabase_realtime: %', SQLERRM;
END $$;

-- Photos
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS media_urls text[];
ALTER TABLE public.messages DROP CONSTRAINT IF EXISTS messages_media_urls_shape;
ALTER TABLE public.messages ADD CONSTRAINT messages_media_urls_shape CHECK (
  media_urls IS NULL OR (
    cardinality(media_urls) BETWEEN 1 AND 10
    AND array_position(media_urls, NULL) IS NULL
    AND media_type = 'image'
    AND media_url = media_urls[1]));

-- Unsend empties the message (see 20261114181000_message_unsend), now photos too,
-- and drops its reactions.
CREATE OR REPLACE FUNCTION public.scrub_unsent_message()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
 IF OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
  NEW.content := NULL;
  NEW.media_url := NULL;
  NEW.media_urls := NULL;
  NEW.media_type := NULL;
  NEW.shared_post_id := NULL;
  NEW.shared_story_id := NULL;
  NEW.shared_profile_id := NULL;
  NEW.shared_from_message_id := NULL;
  NEW.shared_from_conversation_id := NULL;
 END IF;
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.drop_unsent_message_reactions()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
 IF OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
  DELETE FROM public.message_reactions WHERE message_id = NEW.id;
 END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.drop_unsent_message_reactions() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS drop_unsent_message_reactions ON public.messages;
CREATE TRIGGER drop_unsent_message_reactions AFTER UPDATE OF deleted_at ON public.messages
 FOR EACH ROW EXECUTE FUNCTION public.drop_unsent_message_reactions();

COMMIT;
