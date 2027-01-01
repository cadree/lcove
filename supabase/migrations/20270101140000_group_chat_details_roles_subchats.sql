-- Regular group chat planning details (moodboard, checklist, locations, date/time/notes),
-- organizer-approved roles and task claims, co-organizer promotion, add-members, and sub-chats
-- with organizer & co-organizer oversight.
-- Safe to apply to prod before the new frontend deploys (all additions; existing chats untouched).
-- Re-runnable. Rollback: supabase/rollbacks/20270101140000_group_chat_details_roles_subchats.down.sql
BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Helper functions for regular group chats & organizer/co-organizer checks
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.group_chat_root_id(p_conversation_id uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT COALESCE(c.parent_conversation_id, c.id)
  FROM public.conversations c
  WHERE c.id = p_conversation_id;
$$;

CREATE OR REPLACE FUNCTION public.is_regular_group_chat(p_conversation_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.conversations root
    WHERE root.id = public.group_chat_root_id(p_conversation_id)
      AND root.type = 'group'
      AND root.project_id IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM public.creative_trips t WHERE t.conversation_id = root.id
      )
  );
$$;

-- Organizer = creator (created_by) OR co-organizer (conversation_participants.role IN ('owner','moderator'))
-- evaluated on the root group chat so sub-chats inherit the same organizers.
CREATE OR REPLACE FUNCTION public.is_group_chat_organizer(p_conversation_id uuid, p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT p_user_id IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.conversations root
    WHERE root.id = public.group_chat_root_id(p_conversation_id)
      AND root.type = 'group'
      AND (
        root.created_by = p_user_id
        OR public.is_conversation_admin(root.id, p_user_id)
      )
  );
$$;

-- ---------------------------------------------------------------------------
-- 2. Co-organizer promotion (creator only) & adding members to regular groups
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.group_chat_set_organizer(
  p_conversation uuid,
  p_user uuid,
  p_promote boolean
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me uuid := auth.uid();
  root_id uuid := public.group_chat_root_id(p_conversation);
  root public.conversations%ROWTYPE;
  next_role public.group_member_role;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO root FROM public.conversations WHERE id = root_id;
  IF NOT FOUND OR root.type <> 'group' OR root.project_id IS NOT NULL THEN
    RAISE EXCEPTION 'Group chat not found' USING ERRCODE = 'P0002';
  END IF;
  IF root.created_by IS DISTINCT FROM me THEN
    RAISE EXCEPTION 'Only the group creator can manage co-organizers' USING ERRCODE = '42501';
  END IF;
  IF p_user IS NULL OR p_user = root.created_by THEN
    RAISE EXCEPTION 'The group creator is already the organizer' USING ERRCODE = '22023';
  END IF;
  IF NOT public.is_conversation_participant(root.id, p_user) THEN
    RAISE EXCEPTION 'That person is not in this group chat' USING ERRCODE = 'P0002';
  END IF;
  next_role := CASE WHEN COALESCE(p_promote, false)
    THEN 'moderator'::public.group_member_role
    ELSE 'member'::public.group_member_role
  END;
  UPDATE public.conversation_participants
  SET role = next_role
  WHERE conversation_id = root.id AND user_id = p_user;
  RETURN next_role::text;
END $$;

CREATE OR REPLACE FUNCTION public.group_chat_add_members(
  p_conversation uuid,
  p_users uuid[]
) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me uuid := auth.uid();
  root_id uuid := public.group_chat_root_id(p_conversation);
  root public.conversations%ROWTYPE;
  added integer := 0;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO root FROM public.conversations WHERE id = root_id;
  IF NOT FOUND OR NOT public.is_regular_group_chat(root.id) THEN
    RAISE EXCEPTION 'Group chat not found' USING ERRCODE = 'P0002';
  END IF;
  IF NOT public.is_group_chat_organizer(root.id, me) THEN
    RAISE EXCEPTION 'Only an organizer can add people to this group' USING ERRCODE = '42501';
  END IF;
  WITH candidates AS (
    SELECT DISTINCT u AS user_id
    FROM unnest(COALESCE(p_users, '{}'::uuid[])) AS u
    WHERE u IS NOT NULL
      AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = u)
      AND NOT public.either_blocked(me, u)
      AND NOT public.is_conversation_participant(root.id, u)
  ), ins AS (
    INSERT INTO public.conversation_participants (conversation_id, user_id, role)
    SELECT root.id, c.user_id, 'member'::public.group_member_role
    FROM candidates c
    ON CONFLICT DO NOTHING
    RETURNING 1
  )
  SELECT count(*)::integer INTO added FROM ins;
  RETURN added;
END $$;

-- ---------------------------------------------------------------------------
-- 3. Regular group sub-chats (reusing conversations.parent_conversation_id &
--    can_read_conversation so organizers and co-organizers read every sub-chat)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enforce_project_conversation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  parent public.conversations%ROWTYPE;
  trip public.creative_trips%ROWTYPE;
BEGIN
  IF NEW.project_id IS NULL AND NEW.parent_conversation_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.parent_conversation_id IS NULL
     AND NOT COALESCE(NEW.is_client_chat, false)
     AND current_setting('ether.project_chat_for', true) = NEW.project_id::text
     AND public.is_project_creator(NEW.project_id, NEW.created_by) THEN
    RETURN NEW;
  END IF;

  IF NEW.created_by IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Conversation creator must be the signed-in user';
  END IF;

  IF NEW.parent_conversation_id IS NOT NULL THEN
    SELECT * INTO parent FROM public.conversations WHERE id = NEW.parent_conversation_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Parent chat not found';
    END IF;
    IF parent.parent_conversation_id IS NOT NULL THEN
      RAISE EXCEPTION 'Subgroups cannot contain their own subgroups';
    END IF;

    SELECT * INTO trip FROM public.creative_trips WHERE conversation_id = parent.id;
    IF FOUND THEN
      IF NEW.project_id IS NOT NULL THEN
        RAISE EXCEPTION 'Trip sub chats stay on their trip';
      END IF;
      IF trip.status IN ('cancelled', 'completed') THEN
        RAISE EXCEPTION 'This trip is closed';
      END IF;
      IF NOT EXISTS (SELECT 1 FROM public.creative_trip_members m WHERE m.trip_id = trip.id AND m.user_id = auth.uid()) THEN
        RAISE EXCEPTION 'Only travelers on this trip can open a sub chat';
      END IF;
      IF (SELECT count(*) FROM public.conversations WHERE parent_conversation_id = parent.id) >= 20 THEN
        RAISE EXCEPTION 'This trip has 20 sub chats already';
      END IF;
      NEW.type := 'group';
      NEW.visibility := 'private';
      NEW.is_community_hub := false;
      NEW.join_requests_enabled := false;
      RETURN NEW;
    END IF;

    IF parent.type = 'group' AND parent.project_id IS NULL THEN
      IF NEW.project_id IS NOT NULL THEN
        RAISE EXCEPTION 'Sub chats stay on their group';
      END IF;
      IF NOT public.is_conversation_participant(parent.id, auth.uid()) THEN
        RAISE EXCEPTION 'Only group members can open a sub chat';
      END IF;
      IF (SELECT count(*) FROM public.conversations WHERE parent_conversation_id = parent.id) >= 20 THEN
        RAISE EXCEPTION 'This group has 20 sub chats already';
      END IF;
      NEW.type := 'group';
      NEW.visibility := 'private';
      NEW.is_community_hub := false;
      NEW.join_requests_enabled := false;
      RETURN NEW;
    END IF;

    IF COALESCE(parent.is_client_chat, false) THEN
      RAISE EXCEPTION 'Subgroups belong to the main project chat';
    END IF;
    IF parent.project_id IS NULL OR NEW.project_id IS DISTINCT FROM parent.project_id THEN
      RAISE EXCEPTION 'Subgroup must stay on the same project';
    END IF;
    IF NOT (
      public.is_conversation_participant(parent.id, auth.uid())
      OR public.is_project_creator(parent.project_id, auth.uid())
    ) THEN
      RAISE EXCEPTION 'Only project members can open a subgroup';
    END IF;
    NEW.type := 'group';
    NEW.visibility := 'private';
    RETURN NEW;
  END IF;

  IF NOT public.is_project_creator(NEW.project_id, auth.uid()) THEN
    RAISE EXCEPTION 'Only the project owner can create the project chat';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_group_subchat_member()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  parent_id uuid;
BEGIN
  SELECT c.parent_conversation_id INTO parent_id
  FROM public.conversations c
  WHERE c.id = NEW.conversation_id
    AND c.parent_conversation_id IS NOT NULL
    AND c.project_id IS NULL
    AND NOT EXISTS (SELECT 1 FROM public.creative_trips t WHERE t.conversation_id = c.parent_conversation_id);
  IF parent_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF NOT public.is_conversation_participant(parent_id, NEW.user_id) THEN
    RAISE EXCEPTION 'Sub chat members must belong to the parent group chat';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS enforce_group_subchat_member ON public.conversation_participants;
CREATE TRIGGER enforce_group_subchat_member
BEFORE INSERT OR UPDATE OF conversation_id, user_id ON public.conversation_participants
FOR EACH ROW EXECUTE FUNCTION public.enforce_group_subchat_member();

-- Owner of a project, organizer of a trip, or organizer/co-organizer of a regular group chat
-- reads every sub-chat under it. Regular members only read sub-chats they are in.
CREATE OR REPLACE FUNCTION public.can_read_conversation(p_conversation_id uuid, p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT
    p_user_id IS NOT NULL
    AND p_user_id IS NOT DISTINCT FROM auth.uid()
    AND (
      public.is_conversation_participant(p_conversation_id, p_user_id)
      OR EXISTS (
        SELECT 1
        FROM public.conversations c
        JOIN public.projects p ON p.id = c.project_id
        WHERE c.id = p_conversation_id
          AND p.creator_id = p_user_id
      )
      OR EXISTS (
        SELECT 1
        FROM public.conversations c
        JOIN public.creative_trips t ON t.conversation_id = c.parent_conversation_id
        WHERE c.id = p_conversation_id
          AND t.organizer_id = p_user_id
      )
      OR EXISTS (
        SELECT 1
        FROM public.conversations c
        JOIN public.conversations parent ON parent.id = c.parent_conversation_id
        WHERE c.id = p_conversation_id
          AND parent.type = 'group'
          AND parent.project_id IS NULL
          AND public.is_group_chat_organizer(parent.id, p_user_id)
      )
    );
$function$;

CREATE OR REPLACE FUNCTION public.group_chat_subchat_create(
  p_parent uuid,
  p_name text,
  p_members uuid[]
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me uuid := auth.uid();
  root_id uuid := public.group_chat_root_id(p_parent);
  name text := regexp_replace(trim(COALESCE(p_name, '')), '\s+', ' ', 'g');
  chat uuid;
  others uuid[];
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501';
  END IF;
  IF NOT public.is_regular_group_chat(root_id) THEN
    RAISE EXCEPTION 'Group chat not found' USING ERRCODE = 'P0002';
  END IF;
  IF NOT public.is_conversation_participant(root_id, me) THEN
    RAISE EXCEPTION 'Only group members can open a sub chat' USING ERRCODE = '42501';
  END IF;
  IF length(name) < 2 OR length(name) > 60 THEN
    RAISE EXCEPTION 'Name this sub chat (2-60 characters)' USING ERRCODE = '22023';
  END IF;
  IF public.objectionable_text(name) THEN
    RAISE EXCEPTION 'That name is not allowed' USING ERRCODE = '22023';
  END IF;

  SELECT ARRAY(
    SELECT DISTINCT u
    FROM unnest(COALESCE(p_members, '{}'::uuid[])) AS u
    WHERE u IS NOT NULL
      AND u <> me
      AND public.is_conversation_participant(root_id, u)
  ) INTO others;
  IF COALESCE(array_length(others, 1), 0) < 1 THEN
    RAISE EXCEPTION 'Pick at least one other member for this sub chat' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.conversations (type, name, created_by, parent_conversation_id, visibility, is_community_hub, join_requests_enabled)
  VALUES ('group', name, me, root_id, 'private', false, false)
  RETURNING id INTO chat;

  INSERT INTO public.conversation_participants (conversation_id, user_id, role, project_role_name)
  SELECT chat, cp.user_id, 'member'::public.group_member_role, cp.project_role_name
  FROM public.conversation_participants cp
  WHERE cp.conversation_id = root_id
    AND cp.user_id = ANY(array_append(others, me))
  ON CONFLICT DO NOTHING;

  RETURN chat;
END $$;

CREATE OR REPLACE FUNCTION public.group_chat_subchat_add(
  p_chat uuid,
  p_members uuid[]
) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me uuid := auth.uid();
  c public.conversations%ROWTYPE;
  added integer := 0;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO c FROM public.conversations WHERE id = p_chat;
  IF NOT FOUND OR c.parent_conversation_id IS NULL OR NOT public.is_regular_group_chat(c.parent_conversation_id) THEN
    RAISE EXCEPTION 'Sub chat not found' USING ERRCODE = 'P0002';
  END IF;
  IF NOT (c.created_by = me OR public.is_group_chat_organizer(c.parent_conversation_id, me)) THEN
    RAISE EXCEPTION 'Only the sub chat opener or a group organizer can add members' USING ERRCODE = '42501';
  END IF;

  WITH ins AS (
    INSERT INTO public.conversation_participants (conversation_id, user_id, role, project_role_name)
    SELECT c.id, cp.user_id, 'member'::public.group_member_role, cp.project_role_name
    FROM public.conversation_participants cp
    WHERE cp.conversation_id = c.parent_conversation_id
      AND cp.user_id = ANY(COALESCE(p_members, '{}'::uuid[]))
      AND NOT public.is_conversation_participant(c.id, cp.user_id)
    ON CONFLICT DO NOTHING
    RETURNING 1
  )
  SELECT count(*)::integer INTO added FROM ins;
  RETURN added;
END $$;

CREATE OR REPLACE FUNCTION public.group_chat_subchat_remove(
  p_chat uuid,
  p_user uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me uuid := auth.uid();
  c public.conversations%ROWTYPE;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO c FROM public.conversations WHERE id = p_chat;
  IF NOT FOUND OR c.parent_conversation_id IS NULL OR NOT public.is_regular_group_chat(c.parent_conversation_id) THEN
    RAISE EXCEPTION 'Sub chat not found' USING ERRCODE = 'P0002';
  END IF;
  IF p_user IS DISTINCT FROM me THEN
    IF NOT (c.created_by = me OR public.is_group_chat_organizer(c.parent_conversation_id, me)) THEN
      RAISE EXCEPTION 'Only the sub chat opener or a group organizer can remove members' USING ERRCODE = '42501';
    END IF;
    IF public.is_group_chat_organizer(c.parent_conversation_id, p_user) AND (SELECT created_by FROM public.conversations WHERE id = c.parent_conversation_id) = p_user THEN
      RAISE EXCEPTION 'Cannot remove the group creator' USING ERRCODE = '42501';
    END IF;
  END IF;
  DELETE FROM public.conversation_participants WHERE conversation_id = c.id AND user_id = p_user;
  RETURN jsonb_build_object('status', CASE WHEN p_user = me THEN 'left' ELSE 'removed' END);
END $$;

CREATE OR REPLACE FUNCTION public.group_chat_subchats(p_parent uuid)
RETURNS TABLE (
  id uuid,
  name text,
  created_by uuid,
  created_at timestamptz,
  member_count bigint,
  is_member boolean,
  oversight boolean
) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  WITH root AS (
    SELECT public.group_chat_root_id(p_parent) AS id
  )
  SELECT
    c.id,
    c.name,
    c.created_by,
    c.created_at,
    (SELECT count(*) FROM public.conversation_participants cp WHERE cp.conversation_id = c.id) AS member_count,
    public.is_conversation_participant(c.id, auth.uid()) AS is_member,
    NOT public.is_conversation_participant(c.id, auth.uid()) AS oversight
  FROM public.conversations c
  JOIN root r ON c.parent_conversation_id = r.id
  WHERE public.is_regular_group_chat(r.id)
    AND (
      public.is_conversation_participant(c.id, auth.uid())
      OR public.is_group_chat_organizer(r.id, auth.uid())
    )
  ORDER BY c.created_at ASC;
$$;

-- ---------------------------------------------------------------------------
-- 4. Role approval requests (no self-assignment on regular group chats)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.group_chat_role_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role_title text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'declined')),
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS group_chat_role_requests_one_pending
  ON public.group_chat_role_requests (conversation_id, user_id)
  WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS group_chat_role_requests_conv_status
  ON public.group_chat_role_requests (conversation_id, status);

ALTER TABLE public.group_chat_role_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_chat_role_requests FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.group_chat_role_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.group_chat_role_requests TO authenticated;

DROP POLICY IF EXISTS group_role_requests_select ON public.group_chat_role_requests;
CREATE POLICY group_role_requests_select ON public.group_chat_role_requests
  FOR SELECT TO authenticated
  USING (
    public.is_conversation_participant(conversation_id, auth.uid())
    OR public.is_group_chat_organizer(conversation_id, auth.uid())
  );

DROP POLICY IF EXISTS group_role_requests_insert ON public.group_chat_role_requests;
CREATE POLICY group_role_requests_insert ON public.group_chat_role_requests
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND public.is_conversation_participant(conversation_id, auth.uid())
    AND status = 'pending'
    AND reviewed_by IS NULL
    AND reviewed_at IS NULL
  );

DROP POLICY IF EXISTS group_role_requests_delete ON public.group_chat_role_requests;
CREATE POLICY group_role_requests_delete ON public.group_chat_role_requests
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id AND status = 'pending');

CREATE OR REPLACE FUNCTION public.guard_group_role_request()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  clean text := regexp_replace(trim(COALESCE(NEW.role_title, '')), '\s+', ' ', 'g');
BEGIN
  IF length(clean) < 1 OR length(clean) > 40 THEN
    RAISE EXCEPTION 'Keep your role between 1 and 40 characters' USING ERRCODE = '22023';
  END IF;
  IF public.objectionable_text(clean) THEN
    RAISE EXCEPTION 'That text is not allowed' USING ERRCODE = '22023';
  END IF;
  IF lower(clean) IN ('owner','organizer','organiser','admin','administrator','moderator','host','ether','lcove','ether team','ether staff','support')
     AND NOT public.is_group_chat_organizer(NEW.conversation_id, NEW.user_id) THEN
    RAISE EXCEPTION 'Pick a role that describes what you do' USING ERRCODE = '22023';
  END IF;
  NEW.role_title := clean;
  NEW.conversation_id := public.group_chat_root_id(NEW.conversation_id);
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS guard_group_role_request ON public.group_chat_role_requests;
CREATE TRIGGER guard_group_role_request
BEFORE INSERT ON public.group_chat_role_requests
FOR EACH ROW EXECUTE FUNCTION public.guard_group_role_request();

CREATE OR REPLACE FUNCTION public.group_chat_request_role(
  p_conversation uuid,
  p_title text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me uuid := auth.uid();
  root_id uuid := public.group_chat_root_id(p_conversation);
  req_id uuid;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501';
  END IF;
  IF NOT public.is_regular_group_chat(root_id) THEN
    RAISE EXCEPTION 'Group chat not found' USING ERRCODE = 'P0002';
  END IF;
  IF NOT public.is_conversation_participant(root_id, me) THEN
    RAISE EXCEPTION 'Join this chat first' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.group_chat_role_requests
  WHERE conversation_id = root_id AND user_id = me AND status = 'pending';
  INSERT INTO public.group_chat_role_requests (conversation_id, user_id, role_title, status)
  VALUES (root_id, me, p_title, 'pending')
  RETURNING id INTO req_id;
  RETURN req_id;
END $$;

CREATE OR REPLACE FUNCTION public.group_chat_review_role_request(
  p_request_id uuid,
  p_approve boolean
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
    RETURN 'approved';
  END IF;
  RETURN 'declined';
END $$;

-- Update set_chat_role so regular group chat members cannot self-assign an approved role;
-- organizers & co-organizers can set/clear anyone's role (propagated to sub-chats).
CREATE OR REPLACE FUNCTION public.set_chat_role(p_conversation uuid, p_user uuid, p_title text)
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
    END IF;
  ELSE
    UPDATE public.conversation_participants
    SET project_role_name = title
    WHERE conversation_id = p_conversation AND user_id = p_user;
  END IF;
  RETURN title;
END $$;

-- ---------------------------------------------------------------------------
-- 5. Group chat planning details: date/time/notes + board items
--    (moodboard images, checklist with organizer-approved task claims, locations)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.group_chat_details (
  conversation_id uuid PRIMARY KEY REFERENCES public.conversations(id) ON DELETE CASCADE,
  event_date date,
  event_time text,
  notes text,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.group_chat_details ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_chat_details FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.group_chat_details FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.group_chat_details TO authenticated;

DROP POLICY IF EXISTS group_chat_details_select ON public.group_chat_details;
CREATE POLICY group_chat_details_select ON public.group_chat_details
  FOR SELECT TO authenticated
  USING (
    public.is_conversation_participant(conversation_id, auth.uid())
    OR public.is_group_chat_organizer(conversation_id, auth.uid())
  );

DROP POLICY IF EXISTS group_chat_details_insert ON public.group_chat_details;
CREATE POLICY group_chat_details_insert ON public.group_chat_details
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_conversation_participant(conversation_id, auth.uid())
    OR public.is_group_chat_organizer(conversation_id, auth.uid())
  );

DROP POLICY IF EXISTS group_chat_details_update ON public.group_chat_details;
CREATE POLICY group_chat_details_update ON public.group_chat_details
  FOR UPDATE TO authenticated
  USING (
    public.is_conversation_participant(conversation_id, auth.uid())
    OR public.is_group_chat_organizer(conversation_id, auth.uid())
  )
  WITH CHECK (
    public.is_conversation_participant(conversation_id, auth.uid())
    OR public.is_group_chat_organizer(conversation_id, auth.uid())
  );

CREATE TABLE IF NOT EXISTS public.group_chat_board_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('moodboard', 'checklist', 'location')),
  title text NOT NULL,
  detail text,
  image_url text,
  map_url text,
  done boolean NOT NULL DEFAULT false,
  claimed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  claim_status text NOT NULL DEFAULT 'none' CHECK (claim_status IN ('none', 'pending', 'approved')),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS group_chat_board_items_conv_kind
  ON public.group_chat_board_items (conversation_id, kind, created_at);

ALTER TABLE public.group_chat_board_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_chat_board_items FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.group_chat_board_items FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.group_chat_board_items TO authenticated;

DROP POLICY IF EXISTS group_board_select ON public.group_chat_board_items;
CREATE POLICY group_board_select ON public.group_chat_board_items
  FOR SELECT TO authenticated
  USING (
    public.is_conversation_participant(conversation_id, auth.uid())
    OR public.is_group_chat_organizer(conversation_id, auth.uid())
  );

DROP POLICY IF EXISTS group_board_insert ON public.group_chat_board_items;
CREATE POLICY group_board_insert ON public.group_chat_board_items
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_conversation_participant(conversation_id, auth.uid())
    OR public.is_group_chat_organizer(conversation_id, auth.uid())
  );

DROP POLICY IF EXISTS group_board_update ON public.group_chat_board_items;
CREATE POLICY group_board_update ON public.group_chat_board_items
  FOR UPDATE TO authenticated
  USING (
    public.is_conversation_participant(conversation_id, auth.uid())
    OR public.is_group_chat_organizer(conversation_id, auth.uid())
  )
  WITH CHECK (
    public.is_conversation_participant(conversation_id, auth.uid())
    OR public.is_group_chat_organizer(conversation_id, auth.uid())
  );

DROP POLICY IF EXISTS group_board_delete ON public.group_chat_board_items;
CREATE POLICY group_board_delete ON public.group_chat_board_items
  FOR DELETE TO authenticated
  USING (
    created_by = auth.uid()
    OR public.is_group_chat_organizer(conversation_id, auth.uid())
  );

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
  IF NEW.kind = 'moodboard' AND (NEW.image_url IS NULL OR trim(NEW.image_url) = '') THEN
    RAISE EXCEPTION 'Moodboard items need an image' USING ERRCODE = '22023';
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
  NEW.created_by := OLD.created_by;

  -- Claim transition rules
  IF NEW.claimed_by IS DISTINCT FROM OLD.claimed_by OR NEW.claim_status IS DISTINCT FROM OLD.claim_status THEN
    IF NEW.claimed_by IS NULL THEN
      NEW.claim_status := 'none';
      -- Non-organizer can only drop their own claim
      IF NOT is_org AND OLD.claimed_by IS DISTINCT FROM me THEN
        RAISE EXCEPTION 'Only an organizer can unassign someone else''s task' USING ERRCODE = '42501';
      END IF;
    ELSIF NOT is_org THEN
      -- Regular member can only request an unclaimed task for themselves as pending
      IF NEW.claim_status = 'approved' THEN
        RAISE EXCEPTION 'Only an organizer can approve a task claim' USING ERRCODE = '42501';
      END IF;
      IF NEW.claimed_by IS DISTINCT FROM me THEN
        RAISE EXCEPTION 'You can only request a task for yourself' USING ERRCODE = '42501';
      END IF;
      IF OLD.claimed_by IS NOT NULL AND OLD.claimed_by IS DISTINCT FROM me THEN
        RAISE EXCEPTION 'Someone else already requested or claimed this task' USING ERRCODE = '42501';
      END IF;
      NEW.claim_status := 'pending';
    ELSE
      -- Organizer approving/assigning
      IF NEW.claim_status = 'none' THEN
        NEW.claim_status := 'approved';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS guard_group_chat_board_item ON public.group_chat_board_items;
CREATE TRIGGER guard_group_chat_board_item
BEFORE INSERT OR UPDATE ON public.group_chat_board_items
FOR EACH ROW EXECUTE FUNCTION public.guard_group_chat_board_item();

-- When someone leaves a regular group chat, remove them from its sub-chats, clear pending role requests,
-- and release their unfinished checklist claims.
CREATE OR REPLACE FUNCTION public.group_member_left_cleanup()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.conversations c
    WHERE c.id = OLD.conversation_id
      AND c.parent_conversation_id IS NULL
      AND c.type = 'group'
      AND c.project_id IS NULL
  ) THEN
    DELETE FROM public.conversation_participants cp
    USING public.conversations sub
    WHERE cp.conversation_id = sub.id
      AND sub.parent_conversation_id = OLD.conversation_id
      AND cp.user_id = OLD.user_id;

    DELETE FROM public.group_chat_role_requests
    WHERE conversation_id = OLD.conversation_id
      AND user_id = OLD.user_id
      AND status = 'pending';

    UPDATE public.group_chat_board_items
    SET claimed_by = NULL, claim_status = 'none'
    WHERE conversation_id = OLD.conversation_id
      AND claimed_by = OLD.user_id
      AND NOT done;
  END IF;
  RETURN OLD;
END $$;

DROP TRIGGER IF EXISTS group_member_left_cleanup ON public.conversation_participants;
CREATE TRIGGER group_member_left_cleanup
AFTER DELETE ON public.conversation_participants
FOR EACH ROW EXECUTE FUNCTION public.group_member_left_cleanup();

-- ---------------------------------------------------------------------------
-- 6. Explicit function privileges
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION
  public.enforce_group_subchat_member(),
  public.guard_group_role_request(),
  public.guard_group_chat_board_item(),
  public.group_member_left_cleanup(),
  public.enforce_project_conversation()
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enforce_project_conversation() TO service_role;

REVOKE ALL ON FUNCTION
  public.group_chat_root_id(uuid),
  public.is_regular_group_chat(uuid),
  public.is_group_chat_organizer(uuid, uuid),
  public.group_chat_set_organizer(uuid, uuid, boolean),
  public.group_chat_add_members(uuid, uuid[]),
  public.group_chat_subchat_create(uuid, text, uuid[]),
  public.group_chat_subchat_add(uuid, uuid[]),
  public.group_chat_subchat_remove(uuid, uuid),
  public.group_chat_subchats(uuid),
  public.group_chat_request_role(uuid, text),
  public.group_chat_review_role_request(uuid, boolean),
  public.set_chat_role(uuid, uuid, text)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.group_chat_root_id(uuid),
  public.is_regular_group_chat(uuid),
  public.is_group_chat_organizer(uuid, uuid),
  public.group_chat_set_organizer(uuid, uuid, boolean),
  public.group_chat_add_members(uuid, uuid[]),
  public.group_chat_subchat_create(uuid, text, uuid[]),
  public.group_chat_subchat_add(uuid, uuid[]),
  public.group_chat_subchat_remove(uuid, uuid),
  public.group_chat_subchats(uuid),
  public.group_chat_request_role(uuid, text),
  public.group_chat_review_role_request(uuid, boolean),
  public.set_chat_role(uuid, uuid, text)
TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.can_read_conversation(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.can_read_conversation(uuid, uuid) TO anon, authenticated, service_role;

COMMIT;
