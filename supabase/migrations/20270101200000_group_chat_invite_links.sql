-- Shareable invite links for regular group chats.
-- Additive: new tables and functions only. Existing clients ignore them.
-- Tokens are 32 random bytes (256 bits), stored so organizers can copy an active link again.
-- Rollback: supabase/rollbacks/20270101200000_group_chat_invite_links.down.sql

CREATE TABLE IF NOT EXISTS public.group_chat_invite_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  token text NOT NULL UNIQUE,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  max_uses integer CHECK (max_uses IS NULL OR max_uses > 0),
  use_count integer NOT NULL DEFAULT 0 CHECK (use_count >= 0),
  requires_approval boolean NOT NULL DEFAULT true,
  revoked_at timestamptz,
  CONSTRAINT group_chat_invite_token_len CHECK (char_length(token) >= 32)
);
CREATE INDEX IF NOT EXISTS group_chat_invite_links_chat ON public.group_chat_invite_links (conversation_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.group_chat_invite_uses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  link_id uuid NOT NULL REFERENCES public.group_chat_invite_links(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('pending', 'joined', 'declined')),
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid,
  UNIQUE (link_id, user_id)
);
CREATE INDEX IF NOT EXISTS group_chat_invite_uses_chat ON public.group_chat_invite_uses (conversation_id, status);

CREATE TABLE IF NOT EXISTS public.group_chat_invite_removals (
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  removed_by uuid,
  removed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (conversation_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.group_chat_invite_joins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS group_chat_invite_joins_chat ON public.group_chat_invite_joins (conversation_id, created_at);

CREATE TABLE IF NOT EXISTS public.group_chat_invite_hits (
  bucket text NOT NULL,
  hit_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS group_chat_invite_hits_bucket ON public.group_chat_invite_hits (bucket, hit_at DESC);

ALTER TABLE public.group_chat_invite_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_chat_invite_uses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_chat_invite_removals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_chat_invite_joins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_chat_invite_hits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.group_chat_invite_links, public.group_chat_invite_uses, public.group_chat_invite_removals, public.group_chat_invite_joins, public.group_chat_invite_hits FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.group_chat_invite_rate_ok(p_bucket text, p_limit integer)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  n integer;
BEGIN
  DELETE FROM public.group_chat_invite_hits WHERE hit_at < now() - interval '1 hour';
  SELECT count(*) INTO n FROM public.group_chat_invite_hits
   WHERE bucket = p_bucket AND hit_at > now() - interval '1 minute';
  IF n >= p_limit THEN
    RETURN false;
  END IF;
  INSERT INTO public.group_chat_invite_hits(bucket) VALUES (p_bucket);
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.group_chat_invite_client_key()
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  headers json;
  ip text;
BEGIN
  BEGIN
    headers := current_setting('request.headers', true)::json;
  EXCEPTION WHEN others THEN
    headers := NULL;
  END;
  ip := coalesce(headers->>'cf-connecting-ip', headers->>'x-forwarded-for', '');
  ip := split_part(ip, ',', 1);
  IF ip = '' THEN
    RETURN 'unknown';
  END IF;
  RETURN ip;
END;
$$;

CREATE OR REPLACE FUNCTION public.group_chat_invite_root(p_conversation uuid)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT public.group_chat_root_id(p_conversation);
$$;

CREATE OR REPLACE FUNCTION public.group_chat_invite_link_state(p_link public.group_chat_invite_links)
RETURNS text
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT CASE
    WHEN p_link.revoked_at IS NOT NULL THEN 'revoked'
    WHEN p_link.expires_at IS NOT NULL AND p_link.expires_at <= now() THEN 'expired'
    WHEN p_link.max_uses IS NOT NULL AND (
      p_link.use_count + (SELECT count(*) FROM public.group_chat_invite_uses u WHERE u.link_id = p_link.id AND u.status = 'pending')
    ) >= p_link.max_uses THEN 'exhausted'
    ELSE 'ok'
  END;
$$;

CREATE OR REPLACE FUNCTION public.group_chat_invite_create(
  p_conversation uuid,
  p_expires_in text DEFAULT '7d',
  p_max_uses integer DEFAULT NULL,
  p_requires_approval boolean DEFAULT true
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  me uuid := auth.uid();
  root uuid := public.group_chat_root_id(p_conversation);
  expires timestamptz;
  tok text;
  row public.group_chat_invite_links%ROWTYPE;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501'; END IF;
  IF NOT public.is_regular_group_chat(root) THEN RAISE EXCEPTION 'Group chat not found' USING ERRCODE = 'P0002'; END IF;
  IF NOT public.is_group_chat_organizer(root, me) THEN RAISE EXCEPTION 'Only organizers can create invite links' USING ERRCODE = '42501'; END IF;
  IF p_expires_in IS NULL OR p_expires_in = 'never' THEN expires := NULL;
  ELSIF p_expires_in = '24h' THEN expires := now() + interval '24 hours';
  ELSIF p_expires_in = '7d' THEN expires := now() + interval '7 days';
  ELSE RAISE EXCEPTION 'Expiry must be 24h, 7d, or never';
  END IF;
  IF p_max_uses IS NOT NULL AND (p_max_uses < 1 OR p_max_uses > 500) THEN
    RAISE EXCEPTION 'Max uses must be between 1 and 500';
  END IF;
  IF (SELECT count(*) FROM public.group_chat_invite_links WHERE conversation_id = root AND revoked_at IS NULL) >= 20 THEN
    RAISE EXCEPTION 'Revoke an old link before creating another';
  END IF;
  tok := encode(extensions.gen_random_bytes(32), 'hex');
  INSERT INTO public.group_chat_invite_links (conversation_id, token, created_by, expires_at, max_uses, requires_approval)
  VALUES (root, tok, me, expires, p_max_uses, coalesce(p_requires_approval, true))
  RETURNING * INTO row;
  RETURN jsonb_build_object(
    'id', row.id,
    'token', row.token,
    'expires_at', row.expires_at,
    'max_uses', row.max_uses,
    'use_count', row.use_count,
    'requires_approval', row.requires_approval,
    'created_at', row.created_at,
    'revoked_at', row.revoked_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.group_chat_invite_list(p_conversation uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  me uuid := auth.uid();
  root uuid := public.group_chat_root_id(p_conversation);
BEGIN
  IF me IS NULL OR NOT public.is_group_chat_organizer(root, me) THEN
    RAISE EXCEPTION 'Only organizers can see invite links' USING ERRCODE = '42501';
  END IF;
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'id', l.id,
      'token', l.token,
      'expires_at', l.expires_at,
      'max_uses', l.max_uses,
      'use_count', l.use_count,
      'requires_approval', l.requires_approval,
      'created_at', l.created_at,
      'revoked_at', l.revoked_at,
      'state', public.group_chat_invite_link_state(l)
    ) ORDER BY l.created_at DESC)
    FROM public.group_chat_invite_links l
    WHERE l.conversation_id = root
  ), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.group_chat_invite_revoke(p_link uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  me uuid := auth.uid();
  link public.group_chat_invite_links%ROWTYPE;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501'; END IF;
  SELECT * INTO link FROM public.group_chat_invite_links WHERE id = p_link;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invite link not found' USING ERRCODE = 'P0002'; END IF;
  IF NOT public.is_group_chat_organizer(link.conversation_id, me) THEN
    RAISE EXCEPTION 'Only organizers can revoke invite links' USING ERRCODE = '42501';
  END IF;
  UPDATE public.group_chat_invite_links SET revoked_at = coalesce(revoked_at, now()) WHERE id = p_link;
  RETURN jsonb_build_object('id', p_link, 'revoked', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.group_chat_invite_regenerate(p_link uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  me uuid := auth.uid();
  link public.group_chat_invite_links%ROWTYPE;
  expiry text;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501'; END IF;
  SELECT * INTO link FROM public.group_chat_invite_links WHERE id = p_link;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invite link not found' USING ERRCODE = 'P0002'; END IF;
  IF NOT public.is_group_chat_organizer(link.conversation_id, me) THEN
    RAISE EXCEPTION 'Only organizers can regenerate invite links' USING ERRCODE = '42501';
  END IF;
  UPDATE public.group_chat_invite_links SET revoked_at = coalesce(revoked_at, now()) WHERE id = p_link;
  IF link.expires_at IS NULL THEN expiry := 'never';
  ELSIF link.expires_at <= link.created_at + interval '25 hours' THEN expiry := '24h';
  ELSE expiry := '7d';
  END IF;
  RETURN public.group_chat_invite_create(link.conversation_id, expiry, link.max_uses, link.requires_approval);
END;
$$;

CREATE OR REPLACE FUNCTION public.group_chat_invite_preview(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  link public.group_chat_invite_links%ROWTYPE;
  state text;
  root public.conversations%ROWTYPE;
  bg public.chat_backgrounds%ROWTYPE;
  me uuid := auth.uid();
  viewer text := 'signed_out';
  organizer_name text;
  members integer;
BEGIN
  IF NOT public.group_chat_invite_rate_ok('preview:' || public.group_chat_invite_client_key(), 40)
     OR NOT public.group_chat_invite_rate_ok('preview-token:' || left(coalesce(p_token, ''), 16), 80) THEN
    RETURN jsonb_build_object('status', 'rate_limited');
  END IF;
  IF p_token IS NULL OR p_token !~ '^[0-9a-f]{64}$' THEN
    RETURN jsonb_build_object('status', 'invalid');
  END IF;
  SELECT * INTO link FROM public.group_chat_invite_links WHERE token = p_token;
  IF NOT FOUND THEN RETURN jsonb_build_object('status', 'invalid'); END IF;
  state := public.group_chat_invite_link_state(link);
  IF state <> 'ok' THEN RETURN jsonb_build_object('status', state); END IF;
  SELECT * INTO root FROM public.conversations WHERE id = link.conversation_id;
  IF NOT FOUND OR NOT public.is_regular_group_chat(root.id) THEN
    RETURN jsonb_build_object('status', 'invalid');
  END IF;
  SELECT p.display_name INTO organizer_name FROM public.profiles p WHERE p.user_id = root.created_by;
  SELECT count(*) INTO members FROM public.conversation_participants WHERE conversation_id = root.id;
  SELECT * INTO bg FROM public.chat_backgrounds WHERE conversation_id = root.id;
  IF me IS NOT NULL THEN
    IF public.is_conversation_participant(root.id, me) THEN viewer := 'member';
    ELSIF EXISTS (SELECT 1 FROM public.group_chat_invite_removals r WHERE r.conversation_id = root.id AND r.user_id = me) THEN viewer := 'removed';
    ELSIF EXISTS (SELECT 1 FROM public.group_chat_invite_uses u WHERE u.conversation_id = root.id AND u.user_id = me AND u.status = 'pending') THEN viewer := 'pending';
    ELSE viewer := 'none';
    END IF;
  END IF;
  RETURN jsonb_build_object(
    'status', 'ok',
    'conversation_id', root.id,
    'name', coalesce(nullif(root.name, ''), 'Group chat'),
    'organizer_name', coalesce(organizer_name, 'Organizer'),
    'member_count', members,
    'background_kind', coalesce(bg.kind, 'none'),
    'background_preset', bg.preset,
    'requires_approval', link.requires_approval,
    'viewer', viewer
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.group_chat_invite_notify_organizers(p_conversation uuid, p_requester uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  who text;
  chat_name text;
BEGIN
  SELECT display_name INTO who FROM public.profiles WHERE user_id = p_requester;
  SELECT coalesce(nullif(name, ''), 'a group chat') INTO chat_name FROM public.conversations WHERE id = p_conversation;
  INSERT INTO public.notifications (user_id, type, title, body, data)
  SELECT DISTINCT org.user_id,
    'group_chat_invite_request',
    'Join request',
    coalesce(who, 'Someone') || ' asked to join ' || chat_name || ' via invite link.',
    jsonb_build_object('path', '/messages?chat=' || p_conversation || '&members=1', 'conversation_id', p_conversation, 'user_id', p_requester)
  FROM (
    SELECT created_by AS user_id FROM public.conversations WHERE id = p_conversation
    UNION
    SELECT user_id FROM public.conversation_participants
     WHERE conversation_id = p_conversation AND role IN ('owner', 'moderator')
  ) org
  WHERE org.user_id IS NOT NULL AND org.user_id <> p_requester;
END;
$$;

CREATE OR REPLACE FUNCTION public.group_chat_invite_redeem(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  me uuid := auth.uid();
  link public.group_chat_invite_links%ROWTYPE;
  state text;
  existing public.group_chat_invite_uses%ROWTYPE;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501'; END IF;
  IF NOT public.group_chat_invite_rate_ok('redeem:' || me::text, 20) THEN
    RAISE EXCEPTION 'Too many attempts. Try again in a minute.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.user_id = me AND (p.access_status = 'banned' OR coalesce(p.is_suspended, false) OR p.deleted_at IS NOT NULL)
  ) THEN
    RAISE EXCEPTION 'This account cannot join' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO link FROM public.group_chat_invite_links WHERE token = p_token FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'This invite link is not valid'; END IF;
  state := public.group_chat_invite_link_state(link);
  IF state <> 'ok' THEN RAISE EXCEPTION 'This invite link is %', state; END IF;
  IF EXISTS (SELECT 1 FROM public.group_chat_invite_removals r WHERE r.conversation_id = link.conversation_id AND r.user_id = me) THEN
    RAISE EXCEPTION 'You were removed from this chat and cannot rejoin with an invite link' USING ERRCODE = '42501';
  END IF;
  IF public.is_conversation_participant(link.conversation_id, me) THEN
    RETURN jsonb_build_object('status', 'member', 'conversation_id', link.conversation_id);
  END IF;
  SELECT * INTO existing FROM public.group_chat_invite_uses WHERE link_id = link.id AND user_id = me;
  IF existing.status = 'pending' THEN
    RETURN jsonb_build_object('status', 'pending', 'conversation_id', link.conversation_id);
  END IF;
  IF link.requires_approval THEN
    INSERT INTO public.group_chat_invite_uses (link_id, conversation_id, user_id, status)
    VALUES (link.id, link.conversation_id, me, 'pending')
    ON CONFLICT (link_id, user_id) DO UPDATE SET status = 'pending', created_at = now(), reviewed_at = NULL, reviewed_by = NULL;
    PERFORM public.group_chat_invite_notify_organizers(link.conversation_id, me);
    RETURN jsonb_build_object('status', 'pending', 'conversation_id', link.conversation_id);
  END IF;
  INSERT INTO public.conversation_participants (conversation_id, user_id, role)
  VALUES (link.conversation_id, me, 'member')
  ON CONFLICT (conversation_id, user_id) DO NOTHING;
  INSERT INTO public.group_chat_invite_uses (link_id, conversation_id, user_id, status)
  VALUES (link.id, link.conversation_id, me, 'joined')
  ON CONFLICT (link_id, user_id) DO UPDATE SET status = 'joined', reviewed_at = now();
  UPDATE public.group_chat_invite_links SET use_count = use_count + 1 WHERE id = link.id;
  INSERT INTO public.group_chat_invite_joins (conversation_id, user_id) VALUES (link.conversation_id, me);
  RETURN jsonb_build_object('status', 'joined', 'conversation_id', link.conversation_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.group_chat_invite_requests(p_conversation uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  me uuid := auth.uid();
  root uuid := public.group_chat_root_id(p_conversation);
BEGIN
  IF me IS NULL OR NOT public.is_group_chat_organizer(root, me) THEN
    RAISE EXCEPTION 'Only organizers can see join requests' USING ERRCODE = '42501';
  END IF;
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'id', u.id,
      'user_id', u.user_id,
      'display_name', coalesce(p.display_name, 'Someone'),
      'created_at', u.created_at
    ) ORDER BY u.created_at)
    FROM public.group_chat_invite_uses u
    LEFT JOIN public.profiles p ON p.user_id = u.user_id
    WHERE u.conversation_id = root AND u.status = 'pending'
  ), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.group_chat_invite_review(p_request uuid, p_approve boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  me uuid := auth.uid();
  req public.group_chat_invite_uses%ROWTYPE;
  link public.group_chat_invite_links%ROWTYPE;
  state text;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501'; END IF;
  SELECT * INTO req FROM public.group_chat_invite_uses WHERE id = p_request FOR UPDATE;
  IF NOT FOUND OR req.status <> 'pending' THEN RAISE EXCEPTION 'Request not found' USING ERRCODE = 'P0002'; END IF;
  IF NOT public.is_group_chat_organizer(req.conversation_id, me) THEN
    RAISE EXCEPTION 'Only organizers can review join requests' USING ERRCODE = '42501';
  END IF;
  IF NOT p_approve THEN
    UPDATE public.group_chat_invite_uses SET status = 'declined', reviewed_at = now(), reviewed_by = me WHERE id = req.id;
    RETURN jsonb_build_object('status', 'declined');
  END IF;
  SELECT * INTO link FROM public.group_chat_invite_links WHERE id = req.link_id FOR UPDATE;
  IF link.revoked_at IS NOT NULL THEN RAISE EXCEPTION 'This invite link is revoked'; END IF;
  IF link.expires_at IS NOT NULL AND link.expires_at <= now() THEN RAISE EXCEPTION 'This invite link is expired'; END IF;
  IF link.max_uses IS NOT NULL AND link.use_count >= link.max_uses THEN RAISE EXCEPTION 'This invite link is exhausted'; END IF;
  IF EXISTS (SELECT 1 FROM public.group_chat_invite_removals r WHERE r.conversation_id = req.conversation_id AND r.user_id = req.user_id) THEN
    RAISE EXCEPTION 'This person was removed from the chat';
  END IF;
  INSERT INTO public.conversation_participants (conversation_id, user_id, role)
  VALUES (req.conversation_id, req.user_id, 'member')
  ON CONFLICT (conversation_id, user_id) DO NOTHING;
  UPDATE public.group_chat_invite_uses SET status = 'joined', reviewed_at = now(), reviewed_by = me WHERE id = req.id;
  UPDATE public.group_chat_invite_links SET use_count = use_count + 1 WHERE id = link.id;
  INSERT INTO public.group_chat_invite_joins (conversation_id, user_id) VALUES (req.conversation_id, req.user_id);
  INSERT INTO public.notifications (user_id, type, title, body, data)
  VALUES (
    req.user_id,
    'group_chat_invite_approved',
    'You are in',
    'Your request to join was approved.',
    jsonb_build_object('path', '/messages?chat=' || req.conversation_id, 'conversation_id', req.conversation_id)
  );
  RETURN jsonb_build_object('status', 'joined', 'conversation_id', req.conversation_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.group_chat_remove_member(p_conversation uuid, p_user uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  me uuid := auth.uid();
  root uuid := public.group_chat_root_id(p_conversation);
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501'; END IF;
  IF NOT public.is_regular_group_chat(root) OR root IS DISTINCT FROM p_conversation THEN
    RAISE EXCEPTION 'Group chat not found' USING ERRCODE = 'P0002';
  END IF;
  IF NOT public.is_group_chat_organizer(root, me) THEN
    RAISE EXCEPTION 'Only organizers can remove members' USING ERRCODE = '42501';
  END IF;
  IF p_user = me OR p_user = (SELECT created_by FROM public.conversations WHERE id = root) THEN
    RAISE EXCEPTION 'Cannot remove this person' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.conversation_participants WHERE conversation_id = root AND user_id = p_user;
  INSERT INTO public.group_chat_invite_removals (conversation_id, user_id, removed_by)
  VALUES (root, p_user, me)
  ON CONFLICT (conversation_id, user_id) DO UPDATE SET removed_at = now(), removed_by = me;
  UPDATE public.group_chat_invite_uses SET status = 'declined', reviewed_at = now(), reviewed_by = me
   WHERE conversation_id = root AND user_id = p_user AND status = 'pending';
  RETURN jsonb_build_object('status', 'removed');
END;
$$;

CREATE OR REPLACE FUNCTION public.group_chat_invite_clear_removal()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  DELETE FROM public.group_chat_invite_removals
   WHERE conversation_id = NEW.conversation_id AND user_id = NEW.user_id;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS group_chat_invite_clear_removal ON public.conversation_participants;
CREATE TRIGGER group_chat_invite_clear_removal
AFTER INSERT ON public.conversation_participants
FOR EACH ROW EXECUTE FUNCTION public.group_chat_invite_clear_removal();

CREATE OR REPLACE FUNCTION public.group_chat_invite_joins_for(p_conversation uuid)
RETURNS TABLE(id uuid, conversation_id uuid, user_id uuid, display_name text, created_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT j.id, j.conversation_id, j.user_id, p.display_name, j.created_at
  FROM public.group_chat_invite_joins j
  LEFT JOIN public.profiles p ON p.user_id = j.user_id
  WHERE j.conversation_id = p_conversation
    AND auth.uid() IS NOT NULL
    AND public.can_read_conversation(j.conversation_id, auth.uid())
  ORDER BY j.created_at
  LIMIT 200;
$$;

REVOKE ALL ON FUNCTION public.group_chat_invite_rate_ok(text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.group_chat_invite_client_key() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.group_chat_invite_notify_organizers(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.group_chat_invite_link_state(public.group_chat_invite_links) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.group_chat_invite_create(uuid, text, integer, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.group_chat_invite_list(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.group_chat_invite_revoke(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.group_chat_invite_regenerate(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.group_chat_invite_redeem(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.group_chat_invite_requests(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.group_chat_invite_review(uuid, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.group_chat_remove_member(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.group_chat_invite_joins_for(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.group_chat_invite_preview(text) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.group_chat_invite_create(uuid, text, integer, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.group_chat_invite_list(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.group_chat_invite_revoke(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.group_chat_invite_regenerate(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.group_chat_invite_redeem(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.group_chat_invite_requests(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.group_chat_invite_review(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.group_chat_remove_member(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.group_chat_invite_joins_for(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.group_chat_invite_preview(text) TO anon, authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'group_chat_invite_joins'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.group_chat_invite_joins;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'group_chat_invite_uses'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.group_chat_invite_uses;
  END IF;
END $$;

-- Pending applicants can open an invite and request to join. Other pending restrictions stay.
CREATE OR REPLACE FUNCTION public.ether_pending_request_guard()
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE path text := current_setting('request.path', true);
BEGIN
  IF auth.role() = 'service_role' OR auth.uid() IS NULL OR public.ether_member_approved() THEN
    RETURN;
  END IF;
  IF path IN (
    '/profiles','/profiles_public','/user_roles','/passions','/skills',
    '/creative_roles','/user_passions','/user_skills','/user_creative_roles',
    '/questionnaire_responses','/rpc/claim_waitlist_invite',
    '/rpc/get_my_membership_vouch_link','/push_subscriptions','/rpc/get_my_member_referral_code','/rpc/send_member_referral_invite',
    '/rpc/preview_member_referral','/rpc/check_taken_down_media_hash','/rpc/record_media_upload_hash',
    '/rpc/group_chat_invite_preview','/rpc/group_chat_invite_redeem'
  ) THEN RETURN; END IF;
  RAISE EXCEPTION 'Your application is awaiting approval.' USING ERRCODE = '42501';
END;
$$;
