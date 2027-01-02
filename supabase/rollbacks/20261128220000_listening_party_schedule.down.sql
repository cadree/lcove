-- Undo 20261128220000_listening_party_schedule.sql: back to phase A.
DO $cron$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     AND EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'listening-party-reminders') THEN
    PERFORM cron.unschedule('listening-party-reminders');
  END IF;
EXCEPTION WHEN undefined_table OR undefined_function OR invalid_schema_name OR insufficient_privilege THEN
  RAISE NOTICE 'listening-party-reminders was not unscheduled: %', SQLERRM;
END
$cron$;
DROP FUNCTION IF EXISTS public.wake_listening_party_reminders();
DROP FUNCTION IF EXISTS public.claim_listening_party_reminders();
DROP FUNCTION IF EXISTS public.claim_listening_party_invites(uuid);
DROP FUNCTION IF EXISTS public.create_listening_party(uuid[], uuid[], text, uuid, timestamptz, text);
DROP TABLE IF EXISTS public.listening_party_runtime;

-- Phase A versions of the functions this migration replaced.
CREATE OR REPLACE FUNCTION public.create_listening_party(
  p_track_ids uuid[],
  p_conversation_ids uuid[],
  p_title text,
  p_section_id uuid DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_me uuid := auth.uid();
  v_party uuid;
  v_tracks uuid[];
  v_guests uuid[];
BEGIN
  IF v_me IS NULL OR NOT public.ether_member_approved() THEN
    RAISE EXCEPTION 'Sign in as a member to start a listening party' USING ERRCODE = '42501';
  END IF;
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

  INSERT INTO public.listening_parties (host_id, kind, title, section_id, track_ids, expires_at)
  VALUES (v_me, CASE WHEN p_section_id IS NULL THEN 'track' ELSE 'album' END, btrim(p_title), p_section_id, v_tracks, now() + interval '12 hours')
  RETURNING id INTO v_party;
  INSERT INTO public.listening_party_guests (party_id, user_id)
  SELECT v_party, g FROM unnest(v_guests) g;
  RETURN v_party;
END $$;
REVOKE ALL ON FUNCTION public.create_listening_party(uuid[], uuid[], text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_listening_party(uuid[], uuid[], text, uuid) TO authenticated;

-- The private file path for one party song, only for a guest (or the host)
-- while the party is open. party-track-url signs it with a short lifetime.
CREATE OR REPLACE FUNCTION public.party_track_path(p_party uuid, p_track uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT t.audio_file_path
  FROM public.listening_parties p
  JOIN public.exclusive_tracks t ON t.id = p_track AND t.id = ANY (p.track_ids) AND t.artist_user_id = p.host_id
  WHERE p.id = p_party
    AND auth.uid() IS NOT NULL
    AND public.listening_party_open(p)
    AND (
      p.host_id = auth.uid()
      OR EXISTS (SELECT 1 FROM public.listening_party_guests g WHERE g.party_id = p.id AND g.user_id = auth.uid())
    )
    AND NOT public.has_blocked(p.host_id, auth.uid())
    AND NOT public.has_blocked(auth.uid(), p.host_id);
$$;
REVOKE ALL ON FUNCTION public.party_track_path(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.party_track_path(uuid, uuid) TO authenticated, service_role;

-- What the party screen shows, for the host and guests only. Songs come from
-- here (not exclusive_tracks) so a draft premiered at a party still shows.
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


-- party_track_path and listening_party_view above no longer use the doors or start columns.
DROP FUNCTION IF EXISTS public.listening_party_doors_open(public.listening_parties);
DROP INDEX IF EXISTS public.listening_parties_starts_idx;
ALTER TABLE public.listening_party_guests DROP COLUMN IF EXISTS reminded_at;
ALTER TABLE public.listening_party_guests DROP COLUMN IF EXISTS invite_notified_at;
ALTER TABLE public.listening_parties DROP CONSTRAINT IF EXISTS listening_parties_starts_tz_len;
ALTER TABLE public.listening_parties DROP COLUMN IF EXISTS starts_tz;
ALTER TABLE public.listening_parties DROP COLUMN IF EXISTS starts_at;
