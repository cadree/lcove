-- Allow accented and Unicode display names while preserving moderation.
-- No profile rows are changed.
-- Rollback: supabase/rollbacks/20261227000000_unicode_display_name_moderation.down.sql

CREATE OR REPLACE FUNCTION public.reject_objectionable_text()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  sample text;
  row_json jsonb := to_jsonb(NEW);
  profile_name text;
BEGIN
  sample := CASE TG_TABLE_NAME
    WHEN 'posts' THEN row_json ->> 'content'
    WHEN 'post_comments' THEN row_json ->> 'content'
    WHEN 'messages' THEN row_json ->> 'content'
    WHEN 'stream_chat' THEN row_json ->> 'body'
    WHEN 'profiles' THEN concat_ws(' ', row_json ->> 'display_name', row_json ->> 'bio')
    WHEN 'live_streams' THEN concat_ws(' ', row_json ->> 'title', row_json ->> 'description')
    WHEN 'reposts' THEN row_json ->> 'caption'
    ELSE NULL
  END;

  IF public.objectionable_text(sample) THEN
    RAISE EXCEPTION 'That text isn''t allowed.'
      USING ERRCODE = '23514';
  END IF;
  -- Accented display names get the same moderation as their unaccented form.
  IF TG_TABLE_NAME = 'profiles' THEN
    profile_name := row_json ->> 'display_name';
    IF profile_name IS NOT NULL AND octet_length(profile_name) <> char_length(profile_name)
       AND (TG_OP = 'INSERT' OR profile_name IS DISTINCT FROM (to_jsonb(OLD) ->> 'display_name')) THEN
      IF public.objectionable_text(
        regexp_replace(normalize(profile_name, NFKD), U&'[\0300-\036F\1AB0-\1AFF\1DC0-\1DFF\20D0-\20FF\FE20-\FE2F]', '', 'g')
      ) THEN
        RAISE EXCEPTION 'That text isn''t allowed.'
          USING ERRCODE = '23514';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;
