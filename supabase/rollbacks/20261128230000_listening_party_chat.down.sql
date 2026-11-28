-- Undo 20261128230000_listening_party_chat.sql: back to phase B. Party chats
-- that were created stay as ordinary group chats; only the link is removed.
CREATE OR REPLACE FUNCTION public.create_listening_party(
  p_track_ids uuid[],
  p_conversation_ids uuid[],
  p_title text,
  p_section_id uuid DEFAULT NULL,
  p_starts_at timestamptz DEFAULT NULL,
  p_starts_tz text DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_me uuid := auth.uid();
  v_party uuid;
  v_tracks uuid[];
  v_guests uuid[];
  v_tz text;
BEGIN
  IF v_me IS NULL OR NOT public.ether_member_approved() THEN
    RAISE EXCEPTION 'Sign in as a member to start a listening party' USING ERRCODE = '42501';
  END IF;
  IF p_starts_at IS NOT NULL AND (p_starts_at < now() - interval '1 minute' OR p_starts_at > now() + interval '30 days') THEN
    RAISE EXCEPTION 'Pick a start time between now and 30 days from now' USING ERRCODE = '22023';
  END IF;
  -- Only a real zone name is kept (it labels the time in invites); anything else is dropped.
  SELECT z.name INTO v_tz FROM pg_catalog.pg_timezone_names z WHERE z.name = p_starts_tz LIMIT 1;
  IF coalesce(char_length(btrim(p_title)), 0) NOT BETWEEN 1 AND 200 THEN
    RAISE EXCEPTION 'Give the listening party a title' USING ERRCODE = '22023';
  END IF;
  SELECT array_agg(x ORDER BY ord) INTO v_tracks
  FROM (SELECT DISTINCT ON (x) x, ord FROM unnest(p_track_ids) WITH ORDINALITY AS u(x, ord) WHERE x IS NOT NULL ORDER BY x, ord) d;
  IF coalesce(cardinality(v_tracks), 0) NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'Pick 1 to 100 songs' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM unnest(v_tracks) x
    WHERE NOT EXISTS (
      SELECT 1 FROM public.exclusive_tracks t
      WHERE t.id = x AND t.artist_user_id = v_me AND t.audio_file_path IS NOT NULL
    )
  ) THEN
    RAISE EXCEPTION 'You can only start a party with your own uploaded songs' USING ERRCODE = '42501';
  END IF;
  IF p_section_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.music_sections s WHERE s.id = p_section_id AND s.user_id = v_me
  ) THEN
    RAISE EXCEPTION 'That album is not yours' USING ERRCODE = '42501';
  END IF;
  IF coalesce(cardinality(p_conversation_ids), 0) NOT BETWEEN 1 AND 20 THEN
    RAISE EXCEPTION 'Pick 1 to 20 chats' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM unnest(p_conversation_ids) c
    WHERE NOT EXISTS (
      SELECT 1 FROM public.conversation_participants cp WHERE cp.conversation_id = c AND cp.user_id = v_me
    )
  ) THEN
    RAISE EXCEPTION 'You can only invite people from your own chats' USING ERRCODE = '42501';
  END IF;
  SELECT array_agg(DISTINCT cp.user_id) INTO v_guests
  FROM public.conversation_participants cp
  WHERE cp.conversation_id = ANY (p_conversation_ids)
    AND cp.user_id <> v_me
    AND NOT public.has_blocked(v_me, cp.user_id)
    AND NOT public.has_blocked(cp.user_id, v_me);
  IF coalesce(cardinality(v_guests), 0) NOT BETWEEN 1 AND 50 THEN
    RAISE EXCEPTION 'A listening party needs 1 to 50 guests' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.listening_parties (host_id, kind, title, section_id, track_ids, starts_at, starts_tz, expires_at)
  VALUES (v_me, CASE WHEN p_section_id IS NULL THEN 'track' ELSE 'album' END, btrim(p_title), p_section_id, v_tracks,
          p_starts_at, CASE WHEN p_starts_at IS NULL THEN NULL ELSE v_tz END, greatest(now(), coalesce(p_starts_at, now())) + interval '12 hours')
  RETURNING id INTO v_party;
  INSERT INTO public.listening_party_guests (party_id, user_id)
  SELECT v_party, g FROM unnest(v_guests) g;
  RETURN v_party;
END $$;
REVOKE ALL ON FUNCTION public.create_listening_party(uuid[], uuid[], text, uuid, timestamptz, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_listening_party(uuid[], uuid[], text, uuid, timestamptz, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.listening_party_view(p_party uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'id', p.id,
    'kind', p.kind,
    'title', p.title,
    'host_id', p.host_id,
    'host_name', coalesce(mp.display_name, hp.display_name, 'Artist'),
    'host_avatar', hp.avatar_url,
    'open', public.listening_party_open(p),
    'ended_at', p.ended_at,
    'expires_at', p.expires_at,
    'created_at', p.created_at,
    'starts_at', p.starts_at,
    'starts_tz', p.starts_tz,
    'tracks', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', t.id,
        'title', t.title,
        'artist', coalesce(nullif(btrim(t.artist_name), ''), mp.display_name, hp.display_name, 'Artist'),
        'cover', t.cover_image_url,
        'duration', t.duration_seconds
      ) ORDER BY u.ord)
      FROM unnest(p.track_ids) WITH ORDINALITY AS u(tid, ord)
      JOIN public.exclusive_tracks t ON t.id = u.tid AND t.artist_user_id = p.host_id
    ), '[]'::jsonb),
    'guests', coalesce((
      SELECT jsonb_agg(jsonb_build_object('user_id', g.user_id, 'name', coalesce(gp.display_name, 'Member'), 'avatar', gp.avatar_url) ORDER BY g.invited_at, g.user_id)
      FROM public.listening_party_guests g
      LEFT JOIN public.profiles_public gp ON gp.user_id = g.user_id
      WHERE g.party_id = p.id
    ), '[]'::jsonb)
  )
  FROM public.listening_parties p
  LEFT JOIN public.profiles_public hp ON hp.user_id = p.host_id
  LEFT JOIN public.music_profiles mp ON mp.user_id = p.host_id
  WHERE p.id = p_party AND public.listening_party_member(p.id);
$$;
REVOKE ALL ON FUNCTION public.listening_party_view(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.listening_party_view(uuid) TO authenticated;

ALTER TABLE public.listening_parties DROP COLUMN IF EXISTS conversation_id;
