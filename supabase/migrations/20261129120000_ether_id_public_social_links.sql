-- Public Ether ID verify cards include the same social_links already
-- exposed on profiles_public. No new column, no RLS change, no grant change.
-- Do not add user_id or birthday fields to this payload.

CREATE OR REPLACE FUNCTION public.ether_id_public_card(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_name text;
  v_username text;
  v_avatar text;
  v_created timestamptz;
  v_status text;
  v_social jsonb;
BEGIN
  SELECT
    p.display_name,
    p.username,
    p.avatar_url,
    p.created_at,
    public.ether_member_status(p.access_status, p.is_suspended, p.onboarding_completed, p.last_active_at),
    p.social_links
  INTO v_name, v_username, v_avatar, v_created, v_status, v_social
  FROM public.profiles p
  WHERE p.user_id = p_user_id
    AND p.deleted_at IS NULL
    AND p.access_status IS DISTINCT FROM 'banned';

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  RETURN jsonb_build_object(
    'display_name', v_name,
    'username', v_username,
    'avatar_url', v_avatar,
    'status', v_status,
    'member_since', to_char(v_created, 'YYYY-MM-DD'),
    'member_since_label', to_char(v_created, 'FMMonth YYYY'),
    'social_links', v_social
  );
END;
$$;

REVOKE ALL ON FUNCTION public.ether_id_public_card(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ether_id_public_card(uuid) TO service_role;
