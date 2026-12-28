CREATE OR REPLACE FUNCTION public.reject_objectionable_text()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  sample text;
  row_json jsonb := to_jsonb(NEW);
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
  RETURN NEW;
END;
$function$;
