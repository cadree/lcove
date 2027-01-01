-- Chat backgrounds for DMs, group chats and sub-chats.
-- A background is a built-in preset or a photo stored in the private 'avatars' bucket
-- under {uploader}/chat-backgrounds/{conversation}/{file}. Only people who can read the
-- chat can read its photo. DMs: either person. Groups: organizers and co-organizers
-- (is_group_chat_organizer, which reads conversation_participants.role on the root chat).
-- Sub-chats inherit the parent background unless they set their own (kind 'none' = plain).
-- Additive and safe to apply before the new frontend deploys: new tables, new functions,
-- new storage policies scoped to the chat-backgrounds folder. Nothing existing changes.
-- Re-runnable. Rollback: supabase/rollbacks/20270101190000_chat_backgrounds.down.sql
BEGIN;

CREATE TABLE IF NOT EXISTS public.chat_backgrounds (
  conversation_id uuid PRIMARY KEY REFERENCES public.conversations(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('preset', 'photo', 'none')),
  preset text CHECK (preset IS NULL OR preset IN ('dusk', 'haze', 'ember', 'tide', 'bloom', 'graphite')),
  image_path text CHECK (image_path IS NULL OR length(image_path) <= 300),
  dim real NOT NULL DEFAULT 0.55 CHECK (dim >= 0 AND dim <= 0.9),
  blur boolean NOT NULL DEFAULT false,
  set_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  set_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chat_backgrounds_kind_fields CHECK (
    (kind = 'preset' AND preset IS NOT NULL AND image_path IS NULL)
    OR (kind = 'photo' AND image_path IS NOT NULL AND preset IS NULL)
    OR (kind = 'none' AND image_path IS NULL AND preset IS NULL)
  )
);

-- One row per change, shown in the chat as a small system line.
CREATE TABLE IF NOT EXISTS public.chat_background_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  actor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  action text NOT NULL CHECK (action IN ('set', 'removed', 'inherit')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS chat_background_events_conversation_idx
  ON public.chat_background_events (conversation_id, created_at);

ALTER TABLE public.chat_backgrounds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_background_events ENABLE ROW LEVEL SECURITY;

-- Who may change a chat's background.
CREATE OR REPLACE FUNCTION public.can_set_chat_background(p_conversation_id uuid, p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT p_user_id IS NOT NULL
    AND p_user_id IS NOT DISTINCT FROM auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = p_conversation_id
        AND (
          (c.type = 'direct' AND public.is_conversation_participant(c.id, p_user_id))
          OR (c.type = 'group' AND public.is_group_chat_organizer(c.id, p_user_id))
        )
    );
$$;

-- Conversation id encoded in a chat background object path, or null.
CREATE OR REPLACE FUNCTION public.chat_background_path_conversation(p_name text)
RETURNS uuid LANGUAGE plpgsql IMMUTABLE SET search_path = '' AS $$
DECLARE
  parts text[] := storage.foldername(p_name);
BEGIN
  IF parts IS NULL OR array_length(parts, 1) < 3 OR parts[2] <> 'chat-backgrounds' THEN
    RETURN NULL;
  END IF;
  BEGIN
    RETURN parts[3]::uuid;
  EXCEPTION WHEN others THEN
    RETURN NULL;
  END;
END;
$$;

DROP POLICY IF EXISTS chat_backgrounds_select ON public.chat_backgrounds;
CREATE POLICY chat_backgrounds_select ON public.chat_backgrounds
  FOR SELECT TO authenticated
  USING (public.can_read_conversation(conversation_id, auth.uid()));

DROP POLICY IF EXISTS chat_background_events_select ON public.chat_background_events;
CREATE POLICY chat_background_events_select ON public.chat_background_events
  FOR SELECT TO authenticated
  USING (public.can_read_conversation(conversation_id, auth.uid()));

REVOKE ALL ON public.chat_backgrounds FROM anon, authenticated;
REVOKE ALL ON public.chat_background_events FROM anon, authenticated;
GRANT SELECT ON public.chat_backgrounds TO authenticated;
GRANT SELECT ON public.chat_background_events TO authenticated;

-- Storage: photos live in the private avatars bucket under {uid}/chat-backgrounds/{conversation}/.
-- Upload: only into your own folder (existing policy) AND only for a chat you may change.
DROP POLICY IF EXISTS chat_background_upload ON storage.objects;
CREATE POLICY chat_background_upload ON storage.objects
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id <> 'avatars'
    OR (storage.foldername(name))[2] IS DISTINCT FROM 'chat-backgrounds'
    OR (
      (storage.foldername(name))[1] = (auth.uid())::text
      AND public.can_set_chat_background(public.chat_background_path_conversation(name), auth.uid())
    )
  );

-- Read: people who can read the chat (members; organizers overseeing a sub-chat).
-- The existing "Users can view own avatars" policy would otherwise let the uploader
-- keep reading the file after leaving the chat, so this restrictive policy requires
-- chat access for every chat-backgrounds object.
DROP POLICY IF EXISTS chat_background_read_members_only ON storage.objects;
CREATE POLICY chat_background_read_members_only ON storage.objects
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    bucket_id <> 'avatars'
    OR (storage.foldername(name))[2] IS DISTINCT FROM 'chat-backgrounds'
    OR public.can_read_conversation(public.chat_background_path_conversation(name), auth.uid())
  );

DROP POLICY IF EXISTS chat_background_update_members_only ON storage.objects;
CREATE POLICY chat_background_update_members_only ON storage.objects
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (
    bucket_id <> 'avatars'
    OR (storage.foldername(name))[2] IS DISTINCT FROM 'chat-backgrounds'
    OR public.can_read_conversation(public.chat_background_path_conversation(name), auth.uid())
  )
  WITH CHECK (
    bucket_id <> 'avatars'
    OR (storage.foldername(name))[2] IS DISTINCT FROM 'chat-backgrounds'
    OR public.can_set_chat_background(public.chat_background_path_conversation(name), auth.uid())
  );

DROP POLICY IF EXISTS chat_background_read ON storage.objects;
CREATE POLICY chat_background_read ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'avatars'
    AND public.chat_background_path_conversation(name) IS NOT NULL
    AND public.can_read_conversation(public.chat_background_path_conversation(name), auth.uid())
  );

-- Delete: the uploader, or someone who may change that chat (to clean up a replaced photo).
DROP POLICY IF EXISTS chat_background_delete ON storage.objects;
CREATE POLICY chat_background_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'avatars'
    AND public.chat_background_path_conversation(name) IS NOT NULL
    AND (
      (storage.foldername(name))[1] = (auth.uid())::text
      OR public.can_set_chat_background(public.chat_background_path_conversation(name), auth.uid())
    )
  );

-- Effective background for a chat, with sub-chat inheritance.
CREATE OR REPLACE FUNCTION public.get_chat_background(p_conversation_id uuid)
RETURNS TABLE (
  conversation_id uuid,
  source_conversation_id uuid,
  inherited boolean,
  kind text,
  preset text,
  image_path text,
  dim real,
  blur boolean,
  set_by uuid,
  set_by_name text,
  set_at timestamptz,
  can_set boolean,
  is_subchat boolean,
  has_own boolean
) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me uuid := auth.uid();
  parent uuid;
  own public.chat_backgrounds%ROWTYPE;
  src public.chat_backgrounds%ROWTYPE;
  inherited_flag boolean := false;
BEGIN
  IF me IS NULL OR NOT public.can_read_conversation(p_conversation_id, me) THEN
    RETURN;
  END IF;
  SELECT c.parent_conversation_id INTO parent FROM public.conversations c WHERE c.id = p_conversation_id;
  SELECT * INTO own FROM public.chat_backgrounds b WHERE b.conversation_id = p_conversation_id;
  src := own;
  IF own.conversation_id IS NULL AND parent IS NOT NULL THEN
    SELECT * INTO src FROM public.chat_backgrounds b WHERE b.conversation_id = parent;
    inherited_flag := src.conversation_id IS NOT NULL;
  END IF;
  RETURN QUERY SELECT
    p_conversation_id,
    src.conversation_id,
    inherited_flag,
    COALESCE(src.kind, 'none'),
    src.preset,
    src.image_path,
    COALESCE(src.dim, 0.55),
    COALESCE(src.blur, false),
    src.set_by,
    (SELECT p.display_name FROM public.profiles p WHERE p.user_id = src.set_by),
    src.set_at,
    public.can_set_chat_background(p_conversation_id, me),
    parent IS NOT NULL,
    own.conversation_id IS NOT NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_chat_background(
  p_conversation_id uuid,
  p_kind text,
  p_preset text DEFAULT NULL,
  p_image_path text DEFAULT NULL,
  p_dim real DEFAULT 0.55,
  p_blur boolean DEFAULT false
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me uuid := auth.uid();
  old_path text;
BEGIN
  IF NOT public.can_set_chat_background(p_conversation_id, me) THEN
    RAISE EXCEPTION 'Only the organizers can change this chat background' USING ERRCODE = '42501';
  END IF;
  IF p_kind NOT IN ('preset', 'photo') THEN
    RAISE EXCEPTION 'Pick a background' USING ERRCODE = '22023';
  END IF;
  IF p_kind = 'photo' THEN
    IF p_image_path IS NULL
       OR public.chat_background_path_conversation(p_image_path) IS DISTINCT FROM p_conversation_id
       OR (storage.foldername(p_image_path))[1] IS DISTINCT FROM me::text THEN
      RAISE EXCEPTION 'That photo does not belong to this chat' USING ERRCODE = '22023';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id = 'avatars' AND o.name = p_image_path) THEN
      RAISE EXCEPTION 'The photo did not upload' USING ERRCODE = '22023';
    END IF;
  END IF;
  SELECT image_path INTO old_path FROM public.chat_backgrounds WHERE conversation_id = p_conversation_id;

  INSERT INTO public.chat_backgrounds (conversation_id, kind, preset, image_path, dim, blur, set_by, set_at)
  VALUES (
    p_conversation_id, p_kind,
    CASE WHEN p_kind = 'preset' THEN p_preset END,
    CASE WHEN p_kind = 'photo' THEN p_image_path END,
    LEAST(GREATEST(COALESCE(p_dim, 0.55), 0), 0.9), COALESCE(p_blur, false), me, now()
  )
  ON CONFLICT (conversation_id) DO UPDATE SET
    kind = EXCLUDED.kind, preset = EXCLUDED.preset, image_path = EXCLUDED.image_path,
    dim = EXCLUDED.dim, blur = EXCLUDED.blur, set_by = EXCLUDED.set_by, set_at = EXCLUDED.set_at;

  INSERT INTO public.chat_background_events (conversation_id, actor_id, action)
  VALUES (p_conversation_id, me, 'set');
END;
$$;

-- Reset. Main chats and DMs go back to plain. A sub-chat with its own background goes
-- back to the main chat's background; calling again on an inheriting sub-chat makes it plain.
-- p_plain forces plain.
CREATE OR REPLACE FUNCTION public.reset_chat_background(p_conversation_id uuid, p_plain boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me uuid := auth.uid();
  parent uuid;
  own public.chat_backgrounds%ROWTYPE;
BEGIN
  IF NOT public.can_set_chat_background(p_conversation_id, me) THEN
    RAISE EXCEPTION 'Only the organizers can change this chat background' USING ERRCODE = '42501';
  END IF;
  SELECT c.parent_conversation_id INTO parent FROM public.conversations c WHERE c.id = p_conversation_id;
  SELECT * INTO own FROM public.chat_backgrounds b WHERE b.conversation_id = p_conversation_id;

  IF parent IS NOT NULL AND NOT COALESCE(p_plain, false) AND (own.conversation_id IS NULL OR own.kind <> 'none') THEN
    -- Sub-chat: drop its own choice and follow the main chat again.
    IF own.conversation_id IS NULL THEN
      RETURN;
    END IF;
    DELETE FROM public.chat_backgrounds WHERE conversation_id = p_conversation_id;
    INSERT INTO public.chat_background_events (conversation_id, actor_id, action) VALUES (p_conversation_id, me, 'inherit');
    RETURN;
  END IF;

  IF parent IS NULL THEN
    IF own.conversation_id IS NULL THEN
      RETURN;
    END IF;
    DELETE FROM public.chat_backgrounds WHERE conversation_id = p_conversation_id;
  ELSE
    INSERT INTO public.chat_backgrounds (conversation_id, kind, preset, image_path, dim, blur, set_by, set_at)
    VALUES (p_conversation_id, 'none', NULL, NULL, 0.55, false, me, now())
    ON CONFLICT (conversation_id) DO UPDATE SET kind = 'none', preset = NULL, image_path = NULL, set_by = me, set_at = now();
  END IF;
  INSERT INTO public.chat_background_events (conversation_id, actor_id, action) VALUES (p_conversation_id, me, 'removed');
END;
$$;

REVOKE ALL ON FUNCTION public.can_set_chat_background(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.chat_background_path_conversation(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_chat_background(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_chat_background(uuid, text, text, text, real, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reset_chat_background(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_set_chat_background(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.chat_background_path_conversation(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_chat_background(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_chat_background(uuid, text, text, text, real, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reset_chat_background(uuid, boolean) TO authenticated;
CREATE OR REPLACE FUNCTION public.chat_background_events_for(p_conversation_id uuid)
RETURNS TABLE (id uuid, conversation_id uuid, actor_id uuid, actor_name text, action text, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT e.id, e.conversation_id, e.actor_id, p.display_name, e.action, e.created_at
  FROM public.chat_background_events e
  LEFT JOIN public.profiles p ON p.user_id = e.actor_id
  WHERE e.conversation_id = p_conversation_id
    AND auth.uid() IS NOT NULL
    AND public.can_read_conversation(e.conversation_id, auth.uid())
  ORDER BY e.created_at ASC
  LIMIT 200;
$$;
REVOKE ALL ON FUNCTION public.chat_background_events_for(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.chat_background_events_for(uuid) TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'chat_backgrounds') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_backgrounds;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'chat_background_events') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_background_events;
  END IF;
END $$;

COMMIT;
