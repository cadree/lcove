-- Per-role styles for regular group chats. The organizer (or a co-organizer) can pick a
-- look when approving a role request or setting a role; the choice is stored per role title
-- on the root group chat, so the same role looks the same in messages, the header, the
-- member list and sub-chats. Roles without a stored style fall back to a deterministic
-- hash of the title on the client.
-- Additive and re-runnable. Safe to apply before the new frontend deploys: the old
-- 2- and 3-argument calls keep working through defaulted parameters.
-- Rollback: supabase/rollbacks/20270101160000_group_chat_role_styles.down.sql
BEGIN;

CREATE TABLE IF NOT EXISTS public.group_chat_role_styles (
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  role_key text NOT NULL,
  style text NOT NULL CHECK (style IN ('neon-red', 'purple', 'blue', 'teal', 'amber')),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (conversation_id, role_key)
);
ALTER TABLE public.group_chat_role_styles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_chat_role_styles FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.group_chat_role_styles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.group_chat_role_styles TO authenticated;

-- Readable by members of the root group (sub-chat members are always root members) and by organizers.
DROP POLICY IF EXISTS group_role_styles_select ON public.group_chat_role_styles;
CREATE POLICY group_role_styles_select ON public.group_chat_role_styles
  FOR SELECT TO authenticated
  USING (
    public.is_conversation_participant(conversation_id, auth.uid())
    OR public.is_group_chat_organizer(conversation_id, auth.uid())
  );

CREATE OR REPLACE FUNCTION public.group_chat_role_key(p_title text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT lower(regexp_replace(trim(COALESCE(p_title, '')), '\s+', ' ', 'g'));
$$;

-- Organizer/co-organizer only. NULL or '' style removes the stored choice (back to the fallback).
CREATE OR REPLACE FUNCTION public.group_chat_set_role_style(p_conversation uuid, p_title text, p_style text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me uuid := auth.uid();
  root_id uuid := public.group_chat_root_id(p_conversation);
  k text := public.group_chat_role_key(p_title);
  s text := nullif(trim(COALESCE(p_style, '')), '');
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501'; END IF;
  IF root_id IS NULL OR NOT public.is_regular_group_chat(root_id) THEN
    RAISE EXCEPTION 'Group chat not found' USING ERRCODE = 'P0002';
  END IF;
  IF NOT public.is_group_chat_organizer(root_id, me) THEN
    RAISE EXCEPTION 'Only an organizer can pick a role style' USING ERRCODE = '42501';
  END IF;
  IF k = '' THEN RAISE EXCEPTION 'Pick a role first' USING ERRCODE = '22023'; END IF;
  IF s IS NULL THEN
    DELETE FROM public.group_chat_role_styles WHERE conversation_id = root_id AND role_key = k;
    RETURN NULL;
  END IF;
  IF s NOT IN ('neon-red', 'purple', 'blue', 'teal', 'amber') THEN
    RAISE EXCEPTION 'Unknown role style' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.group_chat_role_styles (conversation_id, role_key, style, updated_by, updated_at)
  VALUES (root_id, k, s, me, now())
  ON CONFLICT (conversation_id, role_key)
  DO UPDATE SET style = EXCLUDED.style, updated_by = EXCLUDED.updated_by, updated_at = now();
  RETURN s;
END $$;

-- Same body as 20270101140000 plus optional p_style, applied only when approving.
DROP FUNCTION IF EXISTS public.group_chat_review_role_request(uuid, boolean);
CREATE OR REPLACE FUNCTION public.group_chat_review_role_request(
  p_request_id uuid,
  p_approve boolean,
  p_style text DEFAULT NULL
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me uuid := auth.uid();
  req public.group_chat_role_requests%ROWTYPE;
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
    IF nullif(trim(COALESCE(p_style, '')), '') IS NOT NULL THEN
      PERFORM public.group_chat_set_role_style(req.conversation_id, req.role_title, p_style);
    END IF;
    RETURN 'approved';
  END IF;
  RETURN 'declined';
END $$;

-- Same body as 20270101140000 plus optional p_style (organizers only, regular groups only).
DROP FUNCTION IF EXISTS public.set_chat_role(uuid, uuid, text);
CREATE OR REPLACE FUNCTION public.set_chat_role(p_conversation uuid, p_user uuid, p_title text, p_style text DEFAULT NULL)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me uuid := auth.uid();
  conv public.conversations%ROWTYPE;
  root_id uuid := public.group_chat_root_id(p_conversation);
  title text := nullif(regexp_replace(trim(COALESCE(p_title, '')), '\s+', ' ', 'g'), '');
  boss boolean;
  is_regular boolean;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'Sign in first'; END IF;
  SELECT * INTO conv FROM public.conversations WHERE id = p_conversation;
  IF NOT FOUND OR conv.type <> 'group' THEN RAISE EXCEPTION 'Group chat not found'; END IF;
  IF NOT public.is_conversation_participant(p_conversation, p_user) THEN RAISE EXCEPTION 'Not a member of this chat'; END IF;

  is_regular := public.is_regular_group_chat(p_conversation);
  boss := conv.created_by = me
    OR public.is_conversation_admin(p_conversation, me)
    OR public.is_group_chat_organizer(p_conversation, me)
    OR public.chat_trip_organizer(p_conversation, me)
    OR (conv.project_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.projects WHERE id = conv.project_id AND creator_id = me));

  IF p_user <> me AND NOT boss THEN
    RAISE EXCEPTION 'Only an organizer can change someone else''s role' USING ERRCODE = '42501';
  END IF;
  IF is_regular AND NOT boss AND title IS NOT NULL THEN
    RAISE EXCEPTION 'Request a role from the organizer' USING ERRCODE = '42501';
  END IF;
  IF p_user = me AND NOT public.is_conversation_participant(p_conversation, me) THEN
    RAISE EXCEPTION 'Join this chat first';
  END IF;

  IF title IS NOT NULL THEN
    IF length(title) > 40 THEN RAISE EXCEPTION 'Keep your role under 40 characters'; END IF;
    IF public.objectionable_text(title) THEN RAISE EXCEPTION 'That text is not allowed'; END IF;
    IF lower(title) IN ('owner','organizer','organiser','admin','administrator','moderator','host','ether','lcove','ether team','ether staff','support')
       AND NOT (
         conv.created_by = p_user
         OR public.is_group_chat_organizer(p_conversation, p_user)
         OR public.chat_trip_organizer(p_conversation, p_user)
         OR (conv.project_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.projects WHERE id = conv.project_id AND creator_id = p_user))
       ) THEN
      RAISE EXCEPTION 'Pick a role that describes what you do';
    END IF;
  END IF;

  IF is_regular THEN
    UPDATE public.conversation_participants cp
    SET project_role_name = title
    FROM public.conversations c
    WHERE cp.conversation_id = c.id
      AND (c.id = root_id OR c.parent_conversation_id = root_id)
      AND cp.user_id = p_user;
    IF boss THEN
      DELETE FROM public.group_chat_role_requests
      WHERE conversation_id = root_id AND user_id = p_user AND status = 'pending';
      IF title IS NOT NULL AND nullif(trim(COALESCE(p_style, '')), '') IS NOT NULL THEN
        PERFORM public.group_chat_set_role_style(root_id, title, p_style);
      END IF;
    END IF;
  ELSE
    UPDATE public.conversation_participants
    SET project_role_name = title
    WHERE conversation_id = p_conversation AND user_id = p_user;
  END IF;
  RETURN title;
END $$;

REVOKE ALL ON FUNCTION public.group_chat_role_key(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.group_chat_role_key(text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.group_chat_set_role_style(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.group_chat_set_role_style(uuid, text, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.group_chat_review_role_request(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.group_chat_review_role_request(uuid, boolean, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.set_chat_role(uuid, uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_chat_role(uuid, uuid, text, text) TO authenticated, service_role;

COMMIT;
