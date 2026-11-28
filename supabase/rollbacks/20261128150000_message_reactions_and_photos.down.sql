-- Rollback for 20261128150000_message_reactions_and_photos.sql.
-- Drops every reaction and the extra photos of multi-photo messages (each keeps
-- its first photo in media_url). Ship an app build without reactions and
-- multi-photo first, or those features fail for members on the new build.
BEGIN;

DROP TRIGGER IF EXISTS drop_unsent_message_reactions ON public.messages;
DROP FUNCTION IF EXISTS public.drop_unsent_message_reactions();

-- Unsend as it was in 20261114181000_message_unsend.sql.
CREATE OR REPLACE FUNCTION public.scrub_unsent_message()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
 IF OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
  NEW.content := NULL;
  NEW.media_url := NULL;
  NEW.media_type := NULL;
  NEW.shared_post_id := NULL;
  NEW.shared_story_id := NULL;
  NEW.shared_profile_id := NULL;
  NEW.shared_from_message_id := NULL;
  NEW.shared_from_conversation_id := NULL;
 END IF;
 RETURN NEW;
END $$;

ALTER TABLE public.messages DROP CONSTRAINT IF EXISTS messages_media_urls_shape;
ALTER TABLE public.messages DROP COLUMN IF EXISTS media_urls;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime DROP TABLE public.message_reactions;
EXCEPTION WHEN undefined_object OR undefined_table THEN NULL;
END $$;
DROP TABLE IF EXISTS public.message_reactions;
DROP FUNCTION IF EXISTS public.message_reaction_fill_chat();

COMMIT;
