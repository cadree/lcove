-- Listening parties, phase B: a scheduled start.
-- The host picks a time; invited guests get a push, an in-app notice and an
-- email (existing send-push-notification and the existing transactional email
-- queue; nothing paid is added) saying when to join. At the start each guest
-- gets one reminder push, and the party screen starts in sync by itself.
-- Guests can load the songs from 15 minutes before the start ("doors open").
--
-- Reminders: pg_cron runs wake_listening_party_reminders() every minute. It
-- only POSTs notify-listening-party when listening_party_runtime has a URL and
-- secret, which are set outside this migration (no secret here).
-- Apply by hand after 20261128210000. Rollback: supabase/rollbacks/20261128220000_listening_party_schedule.down.sql

ALTER TABLE public.listening_parties ADD COLUMN IF NOT EXISTS starts_at timestamptz;
ALTER TABLE public.listening_parties ADD COLUMN IF NOT EXISTS starts_tz text;
ALTER TABLE public.listening_parties DROP CONSTRAINT IF EXISTS listening_parties_starts_tz_len;
ALTER TABLE public.listening_parties ADD CONSTRAINT listening_parties_starts_tz_len CHECK (starts_tz IS NULL OR char_length(starts_tz) BETWEEN 1 AND 64);
ALTER TABLE public.listening_party_guests ADD COLUMN IF NOT EXISTS invite_notified_at timestamptz;
ALTER TABLE public.listening_party_guests ADD COLUMN IF NOT EXISTS reminded_at timestamptz;
CREATE INDEX IF NOT EXISTS listening_parties_starts_idx ON public.listening_parties(starts_at) WHERE starts_at IS NOT NULL AND ended_at IS NULL;

-- Service-only wake settings for the reminder job.
CREATE TABLE IF NOT EXISTS public.listening_party_runtime (
  id integer PRIMARY KEY CHECK (id = 1),
  notify_url text,
  notify_secret text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.listening_party_runtime ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.listening_party_runtime FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.listening_party_runtime TO service_role;

-- Guests may load songs while the party is open and the doors are open.
CREATE OR REPLACE FUNCTION public.listening_party_doors_open(p public.listening_parties)
RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT public.listening_party_open(p) AND (p.starts_at IS NULL OR now() >= p.starts_at - interval '15 minutes');
$$;

DROP FUNCTION IF EXISTS public.create_listening_party(uuid[], uuid[], text, uuid);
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

-- Same as phase A, plus the doors for guests (the host can always load their own songs).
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
      OR (public.listening_party_doors_open(p)
          AND EXISTS (SELECT 1 FROM public.listening_party_guests g WHERE g.party_id = p.id AND g.user_id = auth.uid()))
    )
    AND NOT public.has_blocked(p.host_id, auth.uid())
    AND NOT public.has_blocked(auth.uid(), p.host_id);
$$;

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

-- Invite notices for one party, once per guest. Service role only (the
-- notify-listening-party function checks the caller is the host first).
-- wants_* follow notification_preferences (missing row = on).
CREATE OR REPLACE FUNCTION public.claim_listening_party_invites(p_party uuid)
RETURNS TABLE (user_id uuid, email text, host_name text, title text, starts_at timestamptz, starts_tz text, wants_push boolean, wants_email boolean)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = '' AS $$
  WITH claimed AS (
    UPDATE public.listening_party_guests g SET invite_notified_at = now()
    FROM public.listening_parties p
    WHERE g.party_id = p_party AND p.id = g.party_id AND g.invite_notified_at IS NULL
      AND public.listening_party_open(p)
      AND NOT public.has_blocked(p.host_id, g.user_id) AND NOT public.has_blocked(g.user_id, p.host_id)
    RETURNING g.user_id, p.host_id, p.title, p.starts_at, p.starts_tz
  )
  SELECT c.user_id, u.email::text,
         coalesce(mp.display_name, hp.display_name, 'An artist'),
         c.title, c.starts_at, c.starts_tz,
         coalesce(np.push_enabled, true) AND coalesce(np.messages_enabled, true),
         coalesce(np.email_enabled, true) AND coalesce(np.messages_enabled, true)
  FROM claimed c
  LEFT JOIN auth.users u ON u.id = c.user_id
  LEFT JOIN public.profiles_public hp ON hp.user_id = c.host_id
  LEFT JOIN public.music_profiles mp ON mp.user_id = c.host_id
  LEFT JOIN public.notification_preferences np ON np.user_id = c.user_id;
$$;
REVOKE ALL ON FUNCTION public.claim_listening_party_invites(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_listening_party_invites(uuid) TO service_role;

-- Start-time reminders, once per guest, for open parties that started in the
-- last 30 minutes (a late wake still reminds; an old party never does).
CREATE OR REPLACE FUNCTION public.claim_listening_party_reminders()
RETURNS TABLE (party_id uuid, user_id uuid, host_name text, title text, wants_push boolean)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = '' AS $$
  WITH claimed AS (
    UPDATE public.listening_party_guests g SET reminded_at = now()
    FROM public.listening_parties p
    WHERE p.id = g.party_id AND g.reminded_at IS NULL
      AND p.starts_at IS NOT NULL AND p.starts_at <= now() AND p.starts_at > now() - interval '30 minutes'
      AND public.listening_party_open(p)
      AND NOT public.has_blocked(p.host_id, g.user_id) AND NOT public.has_blocked(g.user_id, p.host_id)
    RETURNING g.party_id, g.user_id, p.host_id, p.title
  )
  SELECT c.party_id, c.user_id, coalesce(mp.display_name, hp.display_name, 'An artist'), c.title,
         coalesce(np.push_enabled, true) AND coalesce(np.event_reminders_enabled, true)
  FROM claimed c
  LEFT JOIN public.profiles_public hp ON hp.user_id = c.host_id
  LEFT JOIN public.music_profiles mp ON mp.user_id = c.host_id
  LEFT JOIN public.notification_preferences np ON np.user_id = c.user_id;
$$;
REVOKE ALL ON FUNCTION public.claim_listening_party_reminders() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_listening_party_reminders() TO service_role;

-- Cron entry point: wake notify-listening-party only when a reminder is due
-- and the runtime row is configured. Returns 1 when it sent a wake, else 0.
CREATE OR REPLACE FUNCTION public.wake_listening_party_reminders()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_url text;
  v_secret text;
BEGIN
  SELECT r.notify_url, r.notify_secret INTO v_url, v_secret FROM public.listening_party_runtime r WHERE r.id = 1;
  IF v_url IS NULL OR v_secret IS NULL THEN
    RETURN 0;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.listening_party_guests g JOIN public.listening_parties p ON p.id = g.party_id
    WHERE g.reminded_at IS NULL AND p.starts_at IS NOT NULL AND p.starts_at <= now()
      AND p.starts_at > now() - interval '30 minutes' AND public.listening_party_open(p)
  ) THEN
    RETURN 0;
  END IF;
  BEGIN
    PERFORM net.http_post(
      url := v_url,
      body := '{"mode":"due"}'::jsonb,
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-internal-secret', v_secret),
      timeout_milliseconds := 5000
    );
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'listening party reminder wake was not sent: %', SQLERRM;
    RETURN 0;
  END;
  RETURN 1;
END $$;
REVOKE ALL ON FUNCTION public.wake_listening_party_reminders() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.wake_listening_party_reminders() TO service_role;

DO $cron$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'listening-party-reminders') THEN
    PERFORM cron.unschedule('listening-party-reminders');
  END IF;
  PERFORM cron.schedule('listening-party-reminders', '* * * * *', $job$SELECT public.wake_listening_party_reminders()$job$);
EXCEPTION
  WHEN undefined_table OR undefined_object OR undefined_function OR invalid_schema_name OR insufficient_privilege THEN
    RAISE NOTICE 'listening-party-reminders was not scheduled: %', SQLERRM;
END
$cron$;
