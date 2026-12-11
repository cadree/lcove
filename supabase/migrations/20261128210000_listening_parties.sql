-- Listening parties, phase A: an artist sends one of their hosted songs, or an
-- album of them, to people they already chat with. Guests can play the full
-- songs only while the party is open, and only through the party-track-url
-- function, which signs a short-lived URL after party_track_path() says yes.
-- No storage policy is added for guests, so a guest cannot mint a long-lived
-- signed URL themselves, and downloads still need a paid purchase.
--
-- All writes go through SECURITY DEFINER functions; authenticated has SELECT
-- only, through RLS (host and guests of that party).
-- Apply by hand. Rollback: supabase/rollbacks/20261128210000_listening_parties.down.sql

CREATE TABLE IF NOT EXISTS public.listening_parties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  host_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('track', 'album')),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
  section_id uuid REFERENCES public.music_sections(id) ON DELETE SET NULL,
  track_ids uuid[] NOT NULL CHECK (cardinality(track_ids) BETWEEN 1 AND 100),
  ended_at timestamptz,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS listening_parties_host_idx ON public.listening_parties(host_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.listening_party_guests (
  party_id uuid NOT NULL REFERENCES public.listening_parties(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  invited_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (party_id, user_id)
);
CREATE INDEX IF NOT EXISTS listening_party_guests_user_idx ON public.listening_party_guests(user_id);

-- Host or guest of one party. SECURITY DEFINER so the RLS policies below do not
-- recurse into each other.
CREATE OR REPLACE FUNCTION public.listening_party_member(p_party uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT auth.uid() IS NOT NULL AND (
    EXISTS (SELECT 1 FROM public.listening_parties p WHERE p.id = p_party AND p.host_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.listening_party_guests g WHERE g.party_id = p_party AND g.user_id = auth.uid())
  );
$$;
REVOKE ALL ON FUNCTION public.listening_party_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.listening_party_member(uuid) TO authenticated, service_role;

ALTER TABLE public.listening_parties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.listening_party_guests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.listening_parties FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.listening_party_guests FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.listening_parties TO authenticated;
GRANT SELECT ON public.listening_party_guests TO authenticated;
GRANT ALL ON public.listening_parties TO service_role;
GRANT ALL ON public.listening_party_guests TO service_role;

DROP POLICY IF EXISTS "Hosts and guests see their parties" ON public.listening_parties;
CREATE POLICY "Hosts and guests see their parties" ON public.listening_parties
  FOR SELECT TO authenticated USING (public.listening_party_member(id));
DROP POLICY IF EXISTS "Party members see the guest list" ON public.listening_party_guests;
CREATE POLICY "Party members see the guest list" ON public.listening_party_guests
  FOR SELECT TO authenticated USING (public.listening_party_member(party_id));
-- Same gate every other RLS table carries (20261116091000_pending_member_access).
DROP POLICY IF EXISTS ether_pending_access ON public.listening_parties;
CREATE POLICY ether_pending_access ON public.listening_parties AS RESTRICTIVE
  FOR ALL TO authenticated USING ((SELECT public.ether_member_approved())) WITH CHECK ((SELECT public.ether_member_approved()));
DROP POLICY IF EXISTS ether_pending_access ON public.listening_party_guests;
CREATE POLICY ether_pending_access ON public.listening_party_guests AS RESTRICTIVE
  FOR ALL TO authenticated USING ((SELECT public.ether_member_approved())) WITH CHECK ((SELECT public.ether_member_approved()));

-- Open window for a party: not ended and not expired.
CREATE OR REPLACE FUNCTION public.listening_party_open(p public.listening_parties)
RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT p.ended_at IS NULL AND now() < p.expires_at;
$$;

-- Create a party. Guests are the other people in the chats the host picked, so
-- nobody can be invited who the host could not already message. Blocked pairs
-- are skipped. Every song must be the host's own and have a full file.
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

-- The host closes the party; guests lose access to new song URLs at once.
CREATE OR REPLACE FUNCTION public.end_listening_party(p_party uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.listening_parties SET ended_at = now()
  WHERE id = p_party AND host_id = auth.uid() AND ended_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Only the host can end an open party' USING ERRCODE = '42501';
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.end_listening_party(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.end_listening_party(uuid) TO authenticated;
