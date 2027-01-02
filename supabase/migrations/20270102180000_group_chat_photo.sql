-- Group chat photos. Stored in the public media bucket like profile photos and project covers,
-- under group-photos/{conversation_id}/{file}. Only the organizer and co-organizers of the
-- main group chat can write, replace or remove the photo.
-- Co-organizers cannot UPDATE conversations directly, so changes go through one narrow RPC.
-- Additive; safe to apply before the frontend deploys. Re-runnable.
-- Rollback: supabase/rollbacks/20270102180000_group_chat_photo.down.sql
BEGIN;

CREATE OR REPLACE FUNCTION public.can_set_group_chat_photo(p_conversation uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT auth.uid() IS NOT NULL
    AND public.ether_member_approved()
    AND EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = p_conversation
        AND c.type = 'group'
        AND c.parent_conversation_id IS NULL
        AND (
          public.is_group_chat_organizer(c.id, auth.uid())
          OR (c.project_id IS NOT NULL AND EXISTS (
            SELECT 1 FROM public.projects p WHERE p.id = c.project_id AND p.creator_id = auth.uid()
          ))
        )
    );
$$;

CREATE OR REPLACE FUNCTION public.can_write_group_chat_photo_object(p_name text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  parts text[] := string_to_array(p_name, '/');
BEGIN
  IF parts IS NULL OR array_length(parts, 1) <> 3 OR parts[1] <> 'group-photos' THEN
    RETURN false;
  END IF;
  IF parts[2] !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR parts[3] !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.]jpg$' THEN
    RETURN false;
  END IF;
  RETURN coalesce(public.can_set_group_chat_photo(parts[2]::uuid), false);
END $$;

DROP POLICY IF EXISTS group_chat_photo_insert ON storage.objects;
CREATE POLICY group_chat_photo_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'media' AND public.can_write_group_chat_photo_object(name));

DROP POLICY IF EXISTS group_chat_photo_delete ON storage.objects;
CREATE POLICY group_chat_photo_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'media' AND public.can_write_group_chat_photo_object(name));

DROP POLICY IF EXISTS group_chat_photo_insert_guard ON storage.objects;
CREATE POLICY group_chat_photo_insert_guard ON storage.objects
  AS RESTRICTIVE FOR INSERT TO public
  WITH CHECK (
    bucket_id <> 'media'
    OR split_part(name, '/', 1) <> 'group-photos'
    OR public.can_write_group_chat_photo_object(name)
  );

DROP POLICY IF EXISTS group_chat_photo_update_guard ON storage.objects;
CREATE POLICY group_chat_photo_update_guard ON storage.objects
  AS RESTRICTIVE FOR UPDATE TO public
  USING (
    bucket_id <> 'media'
    OR split_part(name, '/', 1) <> 'group-photos'
    OR public.can_write_group_chat_photo_object(name)
  )
  WITH CHECK (
    bucket_id <> 'media'
    OR split_part(name, '/', 1) <> 'group-photos'
    OR public.can_write_group_chat_photo_object(name)
  );

DROP POLICY IF EXISTS group_chat_photo_delete_guard ON storage.objects;
CREATE POLICY group_chat_photo_delete_guard ON storage.objects
  AS RESTRICTIVE FOR DELETE TO public
  USING (
    bucket_id <> 'media'
    OR split_part(name, '/', 1) <> 'group-photos'
    OR public.can_write_group_chat_photo_object(name)
  );

-- p_path null removes the photo. Returns the new URL and the previous URL.
CREATE OR REPLACE FUNCTION public.group_chat_set_photo(p_conversation uuid, p_path text, p_url text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  conv public.conversations%ROWTYPE;
  next_url text;
  suffix text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO conv FROM public.conversations WHERE id = p_conversation FOR UPDATE;
  IF NOT FOUND OR NOT coalesce(public.can_set_group_chat_photo(p_conversation), false) THEN
    RAISE EXCEPTION 'Only a group organizer or co-organizer can change the group photo' USING ERRCODE = '42501';
  END IF;

  IF p_path IS NOT NULL THEN
    IF NOT public.can_write_group_chat_photo_object(p_path)
       OR split_part(p_path, '/', 2) <> p_conversation::text
       OR NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id = 'media' AND o.name = p_path) THEN
      RAISE EXCEPTION 'Group photo upload not found' USING ERRCODE = '22023';
    END IF;
    suffix := '/storage/v1/object/public/media/' || p_path;
    IF p_url IS NULL OR length(p_url) > 1000
       OR p_url !~ '^https://[A-Za-z0-9.-]+(:[0-9]+)?/storage/v1/object/public/media/'
       OR right(p_url, length(suffix)) <> suffix THEN
      RAISE EXCEPTION 'Invalid group photo' USING ERRCODE = '22023';
    END IF;
    next_url := p_url;
  END IF;

  UPDATE public.conversations SET avatar_url = next_url WHERE id = p_conversation;
  RETURN jsonb_build_object('avatar_url', next_url, 'previous_url', conv.avatar_url);
END $$;

REVOKE ALL ON FUNCTION public.can_set_group_chat_photo(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.can_write_group_chat_photo_object(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.group_chat_set_photo(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_set_group_chat_photo(uuid) TO authenticated, service_role;
-- The storage guards also run for anonymous writes to other objects.
GRANT EXECUTE ON FUNCTION public.can_write_group_chat_photo_object(text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.group_chat_set_photo(uuid, text, text) TO authenticated, service_role;

COMMIT;
