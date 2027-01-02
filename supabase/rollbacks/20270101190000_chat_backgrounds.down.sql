-- Rollback for 20270101190000_chat_backgrounds.sql
BEGIN;
DROP FUNCTION IF EXISTS public.chat_background_events_for(uuid);
DROP FUNCTION IF EXISTS public.reset_chat_background(uuid, boolean);
DROP FUNCTION IF EXISTS public.set_chat_background(uuid, text, text, text, real, boolean);
DROP FUNCTION IF EXISTS public.get_chat_background(uuid);
DROP POLICY IF EXISTS chat_background_upload ON storage.objects;
DROP POLICY IF EXISTS chat_background_read ON storage.objects;
DROP POLICY IF EXISTS chat_background_read_members_only ON storage.objects;
DROP POLICY IF EXISTS chat_background_update_members_only ON storage.objects;
DROP POLICY IF EXISTS chat_background_delete ON storage.objects;
DROP FUNCTION IF EXISTS public.chat_background_path_conversation(text);
DROP FUNCTION IF EXISTS public.can_set_chat_background(uuid, uuid);
DROP TABLE IF EXISTS public.chat_background_events;
DROP TABLE IF EXISTS public.chat_backgrounds;
COMMIT;
