-- Privacy-safe contact matching by hashed, normalized email or phone.
-- Raw address books are never uploaded or stored. Only SHA-256 hashes of
-- domain-separated normalized identifiers ("email:<lower>" / "phone:+<digits>")
-- are compared on the server, and only approved members may call the matcher.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS email_hash text,
  ADD COLUMN IF NOT EXISTS phone_hash text;

CREATE INDEX IF NOT EXISTS idx_profiles_email_hash
  ON public.profiles (email_hash)
  WHERE email_hash IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_phone_hash
  ON public.profiles (phone_hash)
  WHERE phone_hash IS NOT NULL;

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

CREATE OR REPLACE FUNCTION public.sync_profile_contact_hashes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_email text;
BEGIN
  NEW.phone_hash := public.hash_contact_identifier('phone', public.normalize_contact_phone(NEW.phone));

  IF TG_OP = 'INSERT' AND NEW.email_hash IS NULL THEN
    SELECT u.email INTO v_email
    FROM auth.users u
    WHERE u.id = NEW.user_id
      AND u.email_confirmed_at IS NOT NULL;
    NEW.email_hash := public.hash_contact_identifier('email', public.normalize_contact_email(v_email));
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_profile_contact_hashes ON public.profiles;
CREATE TRIGGER trg_sync_profile_contact_hashes
  BEFORE INSERT OR UPDATE OF phone ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_profile_contact_hashes();

CREATE OR REPLACE FUNCTION public.sync_auth_user_email_hash()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.profiles
  SET email_hash = CASE
    WHEN NEW.email_confirmed_at IS NOT NULL
      THEN public.hash_contact_identifier('email', public.normalize_contact_email(NEW.email))
    ELSE NULL
  END
  WHERE user_id = NEW.id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_auth_user_email_hash ON auth.users;
CREATE TRIGGER trg_sync_auth_user_email_hash
  AFTER INSERT OR UPDATE OF email, email_confirmed_at ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_auth_user_email_hash();

-- Backfill confirmed emails and phones on existing profiles.
UPDATE public.profiles p
SET
  email_hash = CASE
    WHEN u.email_confirmed_at IS NOT NULL
      THEN public.hash_contact_identifier('email', public.normalize_contact_email(u.email))
    ELSE NULL
  END,
  phone_hash = public.hash_contact_identifier('phone', public.normalize_contact_phone(p.phone))
FROM auth.users u
WHERE u.id = p.user_id;

-- Match client-hashed contact identifiers against active, approved members.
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
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_clean_hashes text[];
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sign in required' USING ERRCODE = '42501';
  END IF;

  IF NOT public.ether_member_approved() THEN
    RAISE EXCEPTION 'Approved membership required' USING ERRCODE = '42501';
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
      WHEN p.email_hash = ANY(v_clean_hashes) THEN p.email_hash
      ELSE p.phone_hash
    END AS matched_hash,
    p.user_id,
    p.display_name,
    p.avatar_url,
    p.city,
    p.city_display,
    p.member_of,
    EXISTS (
      SELECT 1 FROM public.favorite_friends f
      WHERE f.user_id = v_uid AND f.friend_user_id = p.user_id
    ) AS is_favorite
  FROM public.profiles p
  WHERE p.user_id <> v_uid
    AND p.access_status = 'active'
    AND p.onboarding_completed IS TRUE
    AND (p.email_hash = ANY(v_clean_hashes) OR p.phone_hash = ANY(v_clean_hashes))
    AND NOT public.has_blocked(p.user_id, v_uid)
    AND NOT public.has_blocked(v_uid, p.user_id)
  ORDER BY p.user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.match_contact_hashes(text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.match_contact_hashes(text[]) FROM anon;
GRANT EXECUTE ON FUNCTION public.match_contact_hashes(text[]) TO authenticated;

REVOKE ALL ON FUNCTION public.sync_profile_contact_hashes() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sync_auth_user_email_hash() FROM PUBLIC;
