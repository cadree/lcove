-- Standalone group chat parity with project chats:
-- 1. Organizer-defined open roles (group_chat_roles) with optional slots, description, and role style.
--    Members apply for open roles (extends group_chat_role_requests with role_id); organizers approve/decline.
--    Approved roles show on the member's header & chat bubbles via existing project_role_name + role styles.
-- 2. Moodboard files (any document type, stored in the private 'avatars' bucket under
--    {uid}/group-board/{conversation_id}/{file} with member-only RLS) and links (URL + title).
-- Additive and safe to apply before frontend deploy. Re-runnable.
-- Rollback: supabase/rollbacks/20270102070000_group_chat_project_parity.down.sql
BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Organizer-defined open roles for regular group chats
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.group_chat_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  role_name text NOT NULL,
  description text,
  slots_available integer NOT NULL DEFAULT 1 CHECK (slots_available >= 1 AND slots_available <= 50),
  style text NOT NULL DEFAULT 'purple' CHECK (style IN ('red-neon', 'purple', 'blue', 'teal', 'amber')),
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS group_chat_roles_conv_name_uniq
  ON public.group_chat_roles (conversation_id, lower(role_name));
CREATE INDEX IF NOT EXISTS group_chat_roles_conv_idx
  ON public.group_chat_roles (conversation_id, created_at);

ALTER TABLE public.group_chat_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_chat_roles FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.group_chat_roles FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.group_chat_roles TO authenticated;

DROP POLICY IF EXISTS group_chat_roles_select ON public.group_chat_roles;
CREATE POLICY group_chat_roles_select ON public.group_chat_roles
  FOR SELECT TO authenticated
  USING (
    public.is_conversation_participant(conversation_id, auth.uid())
    OR public.is_group_chat_organizer(conversation_id, auth.uid())
  );

DROP POLICY IF EXISTS group_chat_roles_insert ON public.group_chat_roles;
CREATE POLICY group_chat_roles_insert ON public.group_chat_roles
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_regular_group_chat(conversation_id)
    AND public.is_group_chat_organizer(conversation_id, auth.uid())
  );

DROP POLICY IF EXISTS group_chat_roles_update ON public.group_chat_roles;
CREATE POLICY group_chat_roles_update ON public.group_chat_roles
  FOR UPDATE TO authenticated
  USING (public.is_group_chat_organizer(conversation_id, auth.uid()))
  WITH CHECK (public.is_group_chat_organizer(conversation_id, auth.uid()));

DROP POLICY IF EXISTS group_chat_roles_delete ON public.group_chat_roles;
CREATE POLICY group_chat_roles_delete ON public.group_chat_roles
  FOR DELETE TO authenticated
  USING (public.is_group_chat_organizer(conversation_id, auth.uid()));

CREATE OR REPLACE FUNCTION public.guard_group_chat_role()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me uuid := auth.uid();
  clean text := regexp_replace(trim(COALESCE(NEW.role_name, '')), '\s+', ' ', 'g');
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501';
  END IF;
  IF length(clean) < 1 OR length(clean) > 40 THEN
    RAISE EXCEPTION 'Role name must be between 1 and 40 characters' USING ERRCODE = '22023';
  END IF;
  IF public.objectionable_text(clean) THEN
    RAISE EXCEPTION 'That text is not allowed' USING ERRCODE = '22023';
  END IF;
  IF NEW.description IS NOT NULL THEN
    NEW.description := nullif(trim(NEW.description), '');
    IF NEW.description IS NOT NULL AND length(NEW.description) > 300 THEN
      RAISE EXCEPTION 'Role description must be 300 characters or fewer' USING ERRCODE = '22023';
    END IF;
  END IF;
  NEW.role_name := clean;
  NEW.conversation_id := public.group_chat_root_id(NEW.conversation_id);
  IF NOT public.is_regular_group_chat(NEW.conversation_id) THEN
    RAISE EXCEPTION 'Group chat not found' USING ERRCODE = 'P0002';
  END IF;
  IF NOT public.is_group_chat_organizer(NEW.conversation_id, me) THEN
    RAISE EXCEPTION 'Only an organizer can manage group roles' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.created_by := me;
  ELSE
    IF NEW.conversation_id IS DISTINCT FROM OLD.conversation_id THEN
      RAISE EXCEPTION 'Cannot move role to another group' USING ERRCODE = '42501';
    END IF;
  END IF;
  -- Sync chosen style into group_chat_role_styles so previews & approved pills match
  INSERT INTO public.group_chat_role_styles (conversation_id, role_key, style, updated_by, updated_at)
  VALUES (NEW.conversation_id, public.group_chat_role_key(clean), NEW.style, me, now())
  ON CONFLICT (conversation_id, role_key)
  DO UPDATE SET style = EXCLUDED.style, updated_by = EXCLUDED.updated_by, updated_at = now();
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS guard_group_chat_role ON public.group_chat_roles;
CREATE TRIGGER guard_group_chat_role
BEFORE INSERT OR UPDATE ON public.group_chat_roles
FOR EACH ROW EXECUTE FUNCTION public.guard_group_chat_role();

-- Link role requests to organizer-defined roles (optional; custom role requests still work)
ALTER TABLE public.group_chat_role_requests
  ADD COLUMN IF NOT EXISTS role_id uuid REFERENCES public.group_chat_roles(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS group_chat_role_requests_role_idx
  ON public.group_chat_role_requests (role_id)
  WHERE role_id IS NOT NULL;

-- Apply for an organizer-defined role (members apply only for themselves)
CREATE OR REPLACE FUNCTION public.group_chat_apply_for_role(
  p_role_id uuid
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me uuid := auth.uid();
  r public.group_chat_roles%ROWTYPE;
  filled integer;
  req_id uuid;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO r FROM public.group_chat_roles WHERE id = p_role_id;
  IF NOT FOUND OR NOT public.is_regular_group_chat(r.conversation_id) THEN
    RAISE EXCEPTION 'Role not found' USING ERRCODE = 'P0002';
  END IF;
  IF NOT public.is_conversation_participant(r.conversation_id, me) THEN
    RAISE EXCEPTION 'Join this chat first' USING ERRCODE = '42501';
  END IF;

  SELECT count(*)::integer INTO filled
  FROM public.conversation_participants cp
  WHERE cp.conversation_id = r.conversation_id
    AND cp.project_role_name IS NOT NULL
    AND lower(cp.project_role_name) = lower(r.role_name)
    AND cp.user_id <> me;

  IF filled >= r.slots_available THEN
    RAISE EXCEPTION 'All slots for this role are filled' USING ERRCODE = '22023';
  END IF;

  DELETE FROM public.group_chat_role_requests
  WHERE conversation_id = r.conversation_id AND user_id = me AND status = 'pending';

  INSERT INTO public.group_chat_role_requests (conversation_id, user_id, role_id, role_title, status)
  VALUES (r.conversation_id, me, r.id, r.role_name, 'pending')
  RETURNING id INTO req_id;

  RETURN req_id;
END $$;

REVOKE ALL ON FUNCTION public.group_chat_apply_for_role(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.group_chat_apply_for_role(uuid) TO authenticated, service_role;

-- Update review RPC to respect role slots and default style from group_chat_roles
CREATE OR REPLACE FUNCTION public.group_chat_review_role_request(
  p_request_id uuid,
  p_approve boolean,
  p_style text DEFAULT NULL
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me uuid := auth.uid();
  req public.group_chat_role_requests%ROWTYPE;
  r public.group_chat_roles%ROWTYPE;
  filled integer;
  effective_style text;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO req FROM public.group_chat_role_requests WHERE id = p_request_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Role request not found' USING ERRCODE = 'P0002';
  END IF;
  IF NOT public.is_group_chat_organizer(req.conversation_id, me) THEN
    RAISE EXCEPTION 'Only an organizer can approve or decline role requests' USING ERRCODE = '42501';
  END IF;
  IF req.status <> 'pending' THEN
    RAISE EXCEPTION 'This role request was already reviewed' USING ERRCODE = '22023';
  END IF;

  effective_style := nullif(trim(COALESCE(p_style, '')), '');

  IF p_approve AND req.role_id IS NOT NULL THEN
    SELECT * INTO r FROM public.group_chat_roles WHERE id = req.role_id;
    IF FOUND THEN
      SELECT count(*)::integer INTO filled
      FROM public.conversation_participants cp
      WHERE cp.conversation_id = req.conversation_id
        AND cp.project_role_name IS NOT NULL
        AND lower(cp.project_role_name) = lower(r.role_name)
        AND cp.user_id <> req.user_id;
      IF filled >= r.slots_available THEN
        RAISE EXCEPTION 'All slots for this role are already filled' USING ERRCODE = '22023';
      END IF;
      IF effective_style IS NULL THEN
        effective_style := r.style;
      END IF;
    END IF;
  END IF;

  UPDATE public.group_chat_role_requests
  SET status = CASE WHEN p_approve THEN 'approved' ELSE 'declined' END,
      reviewed_by = me,
      reviewed_at = now()
  WHERE id = req.id;

  IF p_approve THEN
    UPDATE public.conversation_participants cp
    SET project_role_name = req.role_title
    FROM public.conversations c
    WHERE cp.conversation_id = c.id
      AND (c.id = req.conversation_id OR c.parent_conversation_id = req.conversation_id)
      AND cp.user_id = req.user_id;
    IF effective_style IS NOT NULL THEN
      PERFORM public.group_chat_set_role_style(req.conversation_id, req.role_title, effective_style);
    END IF;
    RETURN 'approved';
  END IF;
  RETURN 'declined';
END $$;

REVOKE ALL ON FUNCTION public.group_chat_review_role_request(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.group_chat_review_role_request(uuid, boolean, text) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Moodboard files (private avatars bucket) & links on group_chat_board_items
-- ---------------------------------------------------------------------------
ALTER TABLE public.group_chat_board_items
  ADD COLUMN IF NOT EXISTS item_type text NOT NULL DEFAULT 'image' CHECK (item_type IN ('image', 'file', 'link')),
  ADD COLUMN IF NOT EXISTS file_path text CHECK (file_path IS NULL OR length(file_path) <= 400),
  ADD COLUMN IF NOT EXISTS file_name text CHECK (file_name IS NULL OR length(file_name) <= 200),
  ADD COLUMN IF NOT EXISTS file_mime text CHECK (file_mime IS NULL OR length(file_mime) <= 120),
  ADD COLUMN IF NOT EXISTS file_size bigint CHECK (file_size IS NULL OR (file_size >= 0 AND file_size <= 52428800)),
  ADD COLUMN IF NOT EXISTS link_url text CHECK (link_url IS NULL OR length(link_url) <= 2000);

-- Update guard trigger to validate image / file / link moodboard items
CREATE OR REPLACE FUNCTION public.guard_group_chat_board_item()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me uuid := auth.uid();
  is_org boolean;
  clean_title text := regexp_replace(trim(COALESCE(NEW.title, '')), '\s+', ' ', 'g');
BEGIN
  IF length(clean_title) < 1 OR length(clean_title) > 160 THEN
    RAISE EXCEPTION 'Title must be between 1 and 160 characters' USING ERRCODE = '22023';
  END IF;
  NEW.title := clean_title;
  IF NEW.detail IS NOT NULL AND length(NEW.detail) > 1000 THEN
    RAISE EXCEPTION 'Details must be 1000 characters or fewer' USING ERRCODE = '22023';
  END IF;

  IF NEW.kind = 'moodboard' THEN
    IF NEW.item_type = 'image' THEN
      IF (NEW.image_url IS NULL OR trim(NEW.image_url) = '') AND (NEW.file_path IS NULL OR trim(NEW.file_path) = '') THEN
        RAISE EXCEPTION 'Moodboard images need a photo' USING ERRCODE = '22023';
      END IF;
    ELSIF NEW.item_type = 'file' THEN
      IF NEW.file_path IS NULL OR trim(NEW.file_path) = '' OR NEW.file_name IS NULL OR trim(NEW.file_name) = '' THEN
        RAISE EXCEPTION 'Moodboard files need a file' USING ERRCODE = '22023';
      END IF;
    ELSIF NEW.item_type = 'link' THEN
      IF NEW.link_url IS NULL OR trim(NEW.link_url) !~* '^https?://' THEN
        RAISE EXCEPTION 'Moodboard links must start with http:// or https://' USING ERRCODE = '22023';
      END IF;
      NEW.link_url := trim(NEW.link_url);
    END IF;
  END IF;

  NEW.conversation_id := public.group_chat_root_id(NEW.conversation_id);
  NEW.updated_at := now();
  is_org := public.is_group_chat_organizer(NEW.conversation_id, me);

  IF TG_OP = 'INSERT' THEN
    NEW.created_by := me;
    IF NEW.claimed_by IS NULL THEN
      NEW.claim_status := 'none';
    ELSIF NOT is_org THEN
      IF NEW.claimed_by IS DISTINCT FROM me OR NEW.claim_status = 'approved' THEN
        RAISE EXCEPTION 'Only an organizer can approve or assign tasks' USING ERRCODE = '42501';
      END IF;
      NEW.claim_status := 'pending';
    ELSIF NEW.claim_status = 'none' THEN
      NEW.claim_status := 'approved';
    END IF;
    RETURN NEW;
  END IF;

  -- UPDATE: immutable keys
  IF NEW.conversation_id IS DISTINCT FROM OLD.conversation_id OR NEW.kind IS DISTINCT FROM OLD.kind THEN
    RAISE EXCEPTION 'Cannot change item group or type' USING ERRCODE = '42501';
  END IF;

  -- Claim transition guard (same as 20270101140000)
  IF NOT is_org THEN
    IF NEW.claimed_by IS DISTINCT FROM OLD.claimed_by OR NEW.claim_status IS DISTINCT FROM OLD.claim_status THEN
      IF NEW.claimed_by IS NULL AND OLD.claimed_by = me THEN
        NEW.claim_status := 'none';
      ELSIF NEW.claimed_by = me AND (OLD.claimed_by IS NULL OR OLD.claimed_by = me) THEN
        IF OLD.claim_status = 'approved' AND OLD.claimed_by = me THEN
          NEW.claim_status := 'approved';
        ELSE
          NEW.claim_status := 'pending';
        END IF;
      ELSE
        RAISE EXCEPTION 'Only an organizer can approve or reassign tasks' USING ERRCODE = '42501';
      END IF;
    END IF;
  ELSE
    IF NEW.claimed_by IS NULL THEN
      NEW.claim_status := 'none';
    ELSIF NEW.claim_status = 'none' THEN
      NEW.claim_status := 'approved';
    END IF;
  END IF;

  RETURN NEW;
END $$;

-- Private storage helper & policies for {uid}/group-board/{conversation_id}/{file} in 'avatars' bucket
CREATE OR REPLACE FUNCTION public.group_board_path_conversation(p_name text)
RETURNS uuid LANGUAGE plpgsql IMMUTABLE SET search_path = '' AS $$
DECLARE
  parts text[] := storage.foldername(p_name);
BEGIN
  IF parts IS NULL OR array_length(parts, 1) < 3 OR parts[2] <> 'group-board' THEN
    RETURN NULL;
  END IF;
  BEGIN
    RETURN parts[3]::uuid;
  EXCEPTION WHEN others THEN
    RETURN NULL;
  END;
END;
$$;

DROP POLICY IF EXISTS group_board_upload ON storage.objects;
CREATE POLICY group_board_upload ON storage.objects
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id <> 'avatars'
    OR (storage.foldername(name))[2] IS DISTINCT FROM 'group-board'
    OR (
      (storage.foldername(name))[1] = (auth.uid())::text
      AND public.can_read_conversation(public.group_board_path_conversation(name), auth.uid())
    )
  );

DROP POLICY IF EXISTS group_board_read_members_only ON storage.objects;
CREATE POLICY group_board_read_members_only ON storage.objects
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    bucket_id <> 'avatars'
    OR (storage.foldername(name))[2] IS DISTINCT FROM 'group-board'
    OR public.can_read_conversation(public.group_board_path_conversation(name), auth.uid())
  );

DROP POLICY IF EXISTS group_board_update_members_only ON storage.objects;
CREATE POLICY group_board_update_members_only ON storage.objects
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (
    bucket_id <> 'avatars'
    OR (storage.foldername(name))[2] IS DISTINCT FROM 'group-board'
    OR public.can_read_conversation(public.group_board_path_conversation(name), auth.uid())
  )
  WITH CHECK (
    bucket_id <> 'avatars'
    OR (storage.foldername(name))[2] IS DISTINCT FROM 'group-board'
    OR (
      (storage.foldername(name))[1] = (auth.uid())::text
      AND public.can_read_conversation(public.group_board_path_conversation(name), auth.uid())
    )
  );

DROP POLICY IF EXISTS group_board_read ON storage.objects;
CREATE POLICY group_board_read ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'avatars'
    AND public.group_board_path_conversation(name) IS NOT NULL
    AND public.can_read_conversation(public.group_board_path_conversation(name), auth.uid())
  );

DROP POLICY IF EXISTS group_board_delete ON storage.objects;
CREATE POLICY group_board_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'avatars'
    AND public.group_board_path_conversation(name) IS NOT NULL
    AND (
      (storage.foldername(name))[1] = (auth.uid())::text
      OR public.is_group_chat_organizer(public.group_board_path_conversation(name), auth.uid())
    )
  );


REVOKE ALL ON FUNCTION public.group_board_path_conversation(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.group_board_path_conversation(text) TO authenticated, service_role;

COMMIT;
