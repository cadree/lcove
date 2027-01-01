-- Rollback for 20270101160000_group_chat_role_styles.sql
-- Restores the previous set_chat_role and group_chat_review_role_request from
-- 20270101140000 by re-running that migration's definitions if needed; here we only
-- drop what this migration added and the extra-argument overloads.
BEGIN;
DROP FUNCTION IF EXISTS public.group_chat_review_role_request(uuid, boolean, text);
DROP FUNCTION IF EXISTS public.set_chat_role(uuid, uuid, text, text);
DROP FUNCTION IF EXISTS public.group_chat_set_role_style(uuid, text, text);
DROP FUNCTION IF EXISTS public.group_chat_role_key(text);
DROP TABLE IF EXISTS public.group_chat_role_styles;
COMMIT;
