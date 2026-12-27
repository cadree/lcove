-- Let applicants check uploads against removed media and record their own uploads.
-- Applicants still cannot read either moderation table.
-- Rollback: supabase/rollbacks/20261227010000_pending_media_takedown_check.down.sql
BEGIN;

CREATE OR REPLACE FUNCTION public.record_media_upload_hash(p_sha256 text, p_storage_path text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_path text := btrim(p_storage_path);
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;
  IF NOT public.ether_member_approved() THEN
    IF p_sha256 IS NULL OR lower(p_sha256) !~ '^[0-9a-f]{64}$'
       OR v_path IS NULL
       OR split_part(v_path, '/', 1) <> auth.uid()::text
       OR length(v_path) <= length(auth.uid()::text) + 1
       OR v_path ~ '(^|/)[.][.]?(/|$)'
       OR strpos(v_path, '%') > 0
       OR NOT EXISTS (
         SELECT 1 FROM storage.objects o
         WHERE o.name = v_path
           AND (o.owner_id = auth.uid()::text OR (o.owner_id IS NULL AND o.owner = auth.uid()))
       ) THEN
      RAISE EXCEPTION 'You can only record your own uploaded media.' USING ERRCODE = '42501';
    END IF;
    -- Prevent an applicant from filling the moderation table with repeated hashes.
    PERFORM pg_advisory_xact_lock(hashtextextended('media-upload-hash:' || auth.uid()::text, 0));
    IF NOT EXISTS (
      SELECT 1 FROM public.media_upload_hashes
      WHERE sha256 = lower(p_sha256) AND storage_path = v_path
    ) AND (
      SELECT count(*) FROM public.media_upload_hashes
      WHERE user_id = auth.uid() AND created_at > now() - interval '1 day'
    ) >= 100 THEN
      RAISE EXCEPTION 'Too many media uploads. Try again later.' USING ERRCODE = '54000';
    END IF;
  END IF;
  IF p_sha256 IS NULL OR length(p_sha256) < 64 OR p_storage_path IS NULL OR btrim(p_storage_path) = '' THEN
    RETURN;
  END IF;
  INSERT INTO public.media_upload_hashes (sha256, storage_path, user_id)
  VALUES (lower(p_sha256), v_path, auth.uid())
  ON CONFLICT (sha256, storage_path) DO NOTHING;
END;
$function$;

DO $$ DECLARE def text; BEGIN
  SELECT pg_get_functiondef('public.ether_pending_request_guard()'::regprocedure) INTO def;
  IF position('''/rpc/check_taken_down_media_hash''' in def) > 0
     AND position('''/rpc/record_media_upload_hash''' in def) > 0 THEN RETURN; END IF;
  IF position('''/rpc/preview_member_referral''' in def) = 0
     OR position('''/rpc/check_taken_down_media_hash''' in def) > 0
     OR position('''/rpc/record_media_upload_hash''' in def) > 0 THEN
    RAISE EXCEPTION 'Unexpected pending guard; review before migrating';
  END IF;
  EXECUTE replace(def, '''/rpc/preview_member_referral''',
    '''/rpc/preview_member_referral'',''/rpc/check_taken_down_media_hash'',''/rpc/record_media_upload_hash''');
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;
