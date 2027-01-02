-- Contact matching computed on the server from verified auth identifiers.
-- No columns are added to public.profiles, no trigger is added to auth.users,
-- and no profile rows are backfilled. Raw address books are never stored.
-- Clients send SHA-256 hashes of normalized contact emails/phones. The server
-- hashes confirmed auth.users emails and confirmed auth.users phones only.
-- profiles.phone is unverified and is never used for matching.

-- Remove the earlier staging-only design if it is present.
DROP TRIGGER IF EXISTS trg_sync_auth_user_email_hash ON auth.users;
DROP TRIGGER IF EXISTS trg_sync_profile_contact_hashes ON public.profiles;
DROP FUNCTION IF EXISTS public.sync_auth_user_email_hash();
DROP FUNCTION IF EXISTS public.sync_profile_contact_hashes();
DROP INDEX IF EXISTS public.idx_profiles_email_hash;
DROP INDEX IF EXISTS public.idx_profiles_phone_hash;
ALTER TABLE public.profiles DROP COLUMN IF EXISTS email_hash;
ALTER TABLE public.profiles DROP COLUMN IF EXISTS phone_hash;

CREATE OR REPLACE FUNCTION public.normalize_contact_email(raw_email text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  cleaned text;
BEGIN
  IF raw_email IS NULL THEN
    RETURN NULL;
  END IF;
  cleaned := lower(btrim(raw_email));
  IF cleaned = '' OR position('@' IN cleaned) < 2 OR position('.' IN split_part(cleaned, '@', 2)) < 2 THEN
    RETURN NULL;
  END IF;
  RETURN cleaned;
END;
$$;

CREATE OR REPLACE FUNCTION public.normalize_contact_phone(raw_phone text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  trimmed text;
  digits text;
BEGIN
  IF raw_phone IS NULL THEN
    RETURN NULL;
  END IF;
  trimmed := btrim(raw_phone);
  IF trimmed = '' THEN
    RETURN NULL;
  END IF;
  digits := regexp_replace(trimmed, '[^0-9]', '', 'g');
  IF length(digits) = 10 THEN
    RETURN '+1' || digits;
  ELSIF length(digits) = 11 AND left(digits, 1) = '1' THEN
    RETURN '+' || digits;
  ELSIF length(digits) BETWEEN 7 AND 15 THEN
    RETURN '+' || digits;
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.hash_contact_identifier(kind text, normalized text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE
    WHEN normalized IS NULL OR normalized = '' OR kind NOT IN ('email', 'phone') THEN NULL
    ELSE encode(extensions.digest(convert_to(kind || ':' || normalized, 'UTF8'), 'sha256'), 'hex')
  END;
$$;

REVOKE ALL ON FUNCTION public.normalize_contact_email(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.normalize_contact_phone(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.hash_contact_identifier(text, text) FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.contact_match_attempts (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  window_started_at timestamptz NOT NULL DEFAULT now(),
  attempt_count integer NOT NULL DEFAULT 0
);

ALTER TABLE public.contact_match_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.contact_match_attempts FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.match_contact_hashes(p_hashes text[])
RETURNS TABLE (
  matched_hash text,
  user_id uuid,
  display_name text,
  avatar_url text,
  city text,
  city_display text,
  member_of text,
  is_favorite boolean
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_column
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_clean_hashes text[];
  v_attempts integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sign in required' USING ERRCODE = '42501';
  END IF;

  IF NOT public.ether_member_approved() THEN
    RAISE EXCEPTION 'Approved membership required' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.contact_match_attempts AS a (user_id, window_started_at, attempt_count)
  VALUES (v_uid, now(), 1)
  ON CONFLICT (user_id) DO UPDATE
  SET
    window_started_at = CASE
      WHEN a.window_started_at < now() - interval '1 hour' THEN now()
      ELSE a.window_started_at
    END,
    attempt_count = CASE
      WHEN a.window_started_at < now() - interval '1 hour' THEN 1
      ELSE a.attempt_count + 1
    END
  RETURNING a.attempt_count INTO v_attempts;

  IF v_attempts > 12 THEN
    RAISE EXCEPTION 'Too many contact checks. Try again later.' USING ERRCODE = 'P0001';
  END IF;

  IF p_hashes IS NULL OR array_length(p_hashes, 1) IS NULL THEN
    RETURN;
  END IF;

  SELECT array_agg(h) INTO v_clean_hashes
  FROM (
    SELECT DISTINCT lower(btrim(x)) AS h
    FROM unnest(p_hashes) AS x
    WHERE x IS NOT NULL AND lower(btrim(x)) ~ '^[a-f0-9]{64}$'
    LIMIT 500
  ) sub;

  IF v_clean_hashes IS NULL OR array_length(v_clean_hashes, 1) IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT DISTINCT ON (p.user_id)
    CASE
      WHEN verified.email_hash = ANY(v_clean_hashes) THEN verified.email_hash
      ELSE verified.phone_hash
    END AS matched_hash,
    p.user_id AS user_id,
    p.display_name AS display_name,
    p.avatar_url AS avatar_url,
    p.city AS city,
    p.city_display AS city_display,
    p.member_of AS member_of,
    EXISTS (
      SELECT 1 FROM public.favorite_friends f
      WHERE f.user_id = v_uid AND f.friend_user_id = p.user_id
    ) AS is_favorite
  FROM public.profiles p
  JOIN auth.users u ON u.id = p.user_id
  CROSS JOIN LATERAL (
    SELECT
      CASE
        WHEN u.email_confirmed_at IS NOT NULL
          THEN public.hash_contact_identifier('email', public.normalize_contact_email(u.email))
        ELSE NULL
      END AS email_hash,
      CASE
        WHEN u.phone_confirmed_at IS NOT NULL
          THEN public.hash_contact_identifier('phone', public.normalize_contact_phone(u.phone))
        ELSE NULL
      END AS phone_hash
  ) verified
  WHERE p.user_id <> v_uid
    AND p.access_status = 'active'
    AND p.onboarding_completed IS TRUE
    AND p.deleted_at IS NULL
    AND NOT coalesce(p.is_suspended, false)
    AND u.deleted_at IS NULL
    AND (
      verified.email_hash = ANY(v_clean_hashes)
      OR verified.phone_hash = ANY(v_clean_hashes)
    )
    AND NOT public.has_blocked(p.user_id, v_uid)
    AND NOT public.has_blocked(v_uid, p.user_id)
  ORDER BY p.user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.match_contact_hashes(text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.match_contact_hashes(text[]) FROM anon;
GRANT EXECUTE ON FUNCTION public.match_contact_hashes(text[]) TO authenticated;
