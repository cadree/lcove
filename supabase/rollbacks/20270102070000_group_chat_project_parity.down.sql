BEGIN;
DROP POLICY IF EXISTS group_board_delete ON storage.objects;
DROP POLICY IF EXISTS group_board_read ON storage.objects;
DROP POLICY IF EXISTS group_board_update_members_only ON storage.objects;
DROP POLICY IF EXISTS group_board_read_members_only ON storage.objects;
DROP POLICY IF EXISTS group_board_upload ON storage.objects;
DROP FUNCTION IF EXISTS public.group_board_path_conversation(text);
DROP FUNCTION IF EXISTS public.group_chat_apply_for_role(uuid);
ALTER TABLE public.group_chat_role_requests DROP COLUMN IF EXISTS role_id;
DROP TABLE IF EXISTS public.group_chat_roles;
DROP FUNCTION IF EXISTS public.guard_group_chat_role();
ALTER TABLE public.group_chat_board_items
  DROP COLUMN IF EXISTS link_url,
  DROP COLUMN IF EXISTS file_size,
  DROP COLUMN IF EXISTS file_mime,
  DROP COLUMN IF EXISTS file_name,
  DROP COLUMN IF EXISTS file_path,
  DROP COLUMN IF EXISTS item_type;
COMMIT;
