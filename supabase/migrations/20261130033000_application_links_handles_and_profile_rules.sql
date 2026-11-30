-- Align application-link and profile-completion rules with the client:
-- social OR website is enough, Instagram handles are accepted and stored as
-- public URLs, a photo is required to finish onboarding, and an email cannot
-- be used as a display name. Do not apply this to production from this branch.
BEGIN;

CREATE OR REPLACE FUNCTION public.ether_normalize_applicant_link(p_kind text, p_value text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v text := btrim(COALESCE(p_value, ''));
  v_handle text;
  v_url text;
  v_host text;
  v_is_handle boolean;
BEGIN
  IF v = '' THEN
    RETURN NULL;
  END IF;
  IF length(v) > 500 OR v ~ '[[:space:]]' THEN
    RETURN NULL;
  END IF;
  IF v ~* '^[a-z][a-z0-9+.-]*:' AND v !~* '^https?://' THEN
    RETURN NULL;
  END IF;

  v_is_handle :=
    v !~* '^https?://'
    AND v !~ '/'
    AND v !~* '^(www\.)?(instagram|tiktok|youtube|youtu|linkedin|twitter|x)\.'
    AND v !~* '\.(com|org|net|io|co|app|dev|me|tv|info|edu|gov)([/?#:]|$)';

  IF v_is_handle THEN
    IF p_kind IS NULL OR p_kind = 'website' THEN
      RETURN NULL;
    END IF;
    v_handle := regexp_replace(v, '^@', '');
    CASE p_kind
      WHEN 'tiktok' THEN
        IF v_handle ~ '^[A-Za-z0-9._]{1,24}$' THEN
          RETURN 'https://www.tiktok.com/@' || v_handle;
        END IF;
      WHEN 'twitter' THEN
        IF v_handle ~ '^[A-Za-z0-9_]{1,15}$' THEN
          RETURN 'https://x.com/' || v_handle;
        END IF;
      WHEN 'youtube' THEN
        IF v_handle ~ '^[A-Za-z0-9._-]{3,30}$' THEN
          RETURN 'https://www.youtube.com/@' || v_handle;
        END IF;
      WHEN 'linkedin' THEN
        IF v_handle ~ '^[A-Za-z0-9-]{3,100}$' THEN
          RETURN 'https://www.linkedin.com/in/' || v_handle;
        END IF;
      ELSE
        -- instagram, social_profile, and other social keys
        IF v_handle ~ '^[A-Za-z0-9._]{1,30}$' THEN
          RETURN 'https://instagram.com/' || v_handle;
        END IF;
    END CASE;
    RETURN NULL;
  END IF;

  v_url := CASE WHEN v ~* '^https?://' THEN v ELSE 'https://' || v END;
  IF v_url !~* '^https?://[a-z0-9][a-z0-9.-]*[.][a-z]{2,}(:[0-9]+)?([/?#][^[:space:]]*)?$' THEN
    RETURN NULL;
  END IF;
  v_host := lower(split_part(regexp_replace(v_url, '^https?://', '', 'i'), '/', 1));
  IF v_host ~ '^(localhost|127[.]|0[.]|10[.]|192[.]168[.]|172[.](1[6-9]|2[0-9]|3[01])[.])' THEN
    RETURN NULL;
  END IF;
  RETURN v_url;
END;
$$;

CREATE OR REPLACE FUNCTION public.ether_require_application_links()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_social text;
  v_site text;
  v_kind text;
  v_raw text;
  v_norm text;
  v_links jsonb := COALESCE(NEW.social_links, '{}'::jsonb);
BEGIN
  IF NEW.onboarding_completed IS NOT TRUE
     OR NEW.access_status IS DISTINCT FROM 'pending'
     OR (OLD.onboarding_completed IS TRUE AND NEW.social_links IS NOT DISTINCT FROM OLD.social_links) THEN
    RETURN NEW;
  END IF;

  FOREACH v_kind IN ARRAY ARRAY['social_profile','instagram','twitter','tiktok','youtube','linkedin','website'] LOOP
    v_raw := NULLIF(btrim(v_links->>v_kind), '');
    IF v_raw IS NULL THEN
      CONTINUE;
    END IF;
    v_norm := public.ether_normalize_applicant_link(v_kind, v_raw);
    IF v_norm IS NULL THEN
      IF v_kind = 'website' THEN
        RAISE EXCEPTION 'Enter a valid website or portfolio URL.'
          USING ERRCODE = '23514';
      ELSE
        RAISE EXCEPTION 'Enter an Instagram handle or a public social URL, such as @yourname or instagram.com/yourname.'
          USING ERRCODE = '23514';
      END IF;
    END IF;
    v_links := jsonb_set(v_links, ARRAY[v_kind], to_jsonb(v_norm));
    IF v_kind = 'website' THEN
      v_site := v_norm;
    ELSIF v_social IS NULL THEN
      v_social := v_norm;
    END IF;
  END LOOP;

  NEW.social_links := v_links;

  IF v_social IS NULL AND v_site IS NULL THEN
    RAISE EXCEPTION 'A public social profile OR website/portfolio URL is required for review.'
      USING ERRCODE = '23514';
  END IF;

  IF v_social IS NULL AND NOT EXISTS (
      SELECT 1 FROM auth.users u
      WHERE u.id = NEW.user_id AND u.email IS NOT NULL AND u.email_confirmed_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Verify your account email before submitting a website-only application.'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS ether_require_application_links ON public.profiles;
CREATE TRIGGER ether_require_application_links
  BEFORE UPDATE OF onboarding_completed, social_links ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.ether_require_application_links();

REVOKE ALL ON FUNCTION public.ether_normalize_applicant_link(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ether_require_application_links() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ether_normalize_applicant_link(text, text) TO postgres, service_role;

CREATE OR REPLACE FUNCTION public.validate_profile_completion()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.onboarding_completed = true AND (NEW.display_name IS NULL OR btrim(NEW.display_name) = '') THEN
    RAISE EXCEPTION 'Cannot complete onboarding without a display name';
  END IF;

  IF NEW.access_status = 'active' AND (NEW.display_name IS NULL OR btrim(NEW.display_name) = '') THEN
    RAISE EXCEPTION 'Cannot activate account without a display name';
  END IF;

  IF NEW.display_name IS NOT NULL AND position('@' in NEW.display_name) > 0 THEN
    IF TG_OP = 'INSERT'
       OR NEW.display_name IS DISTINCT FROM OLD.display_name
       OR (NEW.onboarding_completed = true AND OLD.onboarding_completed IS DISTINCT FROM true)
       OR (NEW.access_status = 'active' AND OLD.access_status IS DISTINCT FROM 'active') THEN
      RAISE EXCEPTION 'Use your name here, not your email.';
    END IF;
  END IF;

  IF NEW.onboarding_completed = true
     AND (TG_OP = 'INSERT' OR OLD.onboarding_completed IS DISTINCT FROM true)
     AND (NEW.avatar_url IS NULL OR btrim(NEW.avatar_url) = '') THEN
    RAISE EXCEPTION 'Add a photo to continue.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS validate_profile_before_update ON public.profiles;
CREATE TRIGGER validate_profile_before_update
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_profile_completion();

DROP TRIGGER IF EXISTS validate_profile_before_insert ON public.profiles;
CREATE TRIGGER validate_profile_before_insert
  BEFORE INSERT ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_profile_completion();

REVOKE ALL ON FUNCTION public.validate_profile_completion() FROM PUBLIC, anon, authenticated;

COMMIT;
