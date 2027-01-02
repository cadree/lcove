-- Undo 20261227010000_pending_media_takedown_check.sql.
BEGIN;
DO $$ DECLARE def text; BEGIN
  SELECT pg_get_functiondef('public.ether_pending_request_guard()'::regprocedure) INTO def;
  EXECUTE replace(def, ',''/rpc/check_taken_down_media_hash'',''/rpc/record_media_upload_hash''', '');
END $$;

CREATE OR REPLACE FUNCTION public.record_media_upload_hash(p_sha256 text, p_storage_path text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;
  IF p_sha256 IS NULL OR length(p_sha256) < 64 OR p_storage_path IS NULL OR btrim(p_storage_path) = '' THEN
    RETURN;
  END IF;
  INSERT INTO public.media_upload_hashes (sha256, storage_path, user_id)
  VALUES (lower(p_sha256), btrim(p_storage_path), auth.uid())
  ON CONFLICT (sha256, storage_path) DO NOTHING;
END;
$function$;

NOTIFY pgrst, 'reload schema';
COMMIT;
