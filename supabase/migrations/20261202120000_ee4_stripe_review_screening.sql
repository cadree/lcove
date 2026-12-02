-- EE-4: violent-extremism text filter, report reasons, story moderation,
-- exact SHA-256 denylist of already taken-down media, and policy strikes.
-- Prepared only. Do not apply this migration from the box.

-- ---------------------------------------------------------------------------
-- Text filter: same banned tokens, plus a conservative extremism list.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.objectionable_text(input text)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  normalized text;
  token text;
  banned text[] := ARRAY[
    'porn', 'porno', 'xxx', 'nude', 'nudes', 'slut', 'whore',
    'faggot', 'nigger', 'nigga', 'retard', 'kike'
  ];
  extremism_tokens text[] := ARRAY[
    'isis', 'isil'
  ];
  extremism_phrases text[] := ARRAY[
    'kill yourself',
    'islamic state',
    'al qaeda',
    'al qaida',
    'boko haram',
    'al shabaab',
    'hayat tahrir',
    'tahrir al sham',
    'heil hitler',
    'sieg heil',
    'kill all',
    'make a bomb',
    'build a bomb',
    'pipe bomb',
    'join isis',
    'join isil'
  ];
  phrase text;
BEGIN
  IF input IS NULL OR btrim(input) = '' THEN
    RETURN false;
  END IF;

  normalized := lower(input);
  normalized := replace(normalized, '0', 'o');
  normalized := replace(normalized, '1', 'i');
  normalized := replace(normalized, '3', 'e');
  normalized := replace(normalized, '4', 'a');
  normalized := replace(normalized, '5', 's');
  normalized := replace(normalized, '@', 'a');
  normalized := replace(normalized, '$', 's');
  normalized := regexp_replace(normalized, '[^a-z]+', ' ', 'g');
  normalized := btrim(regexp_replace(normalized, '\s+', ' ', 'g'));

  FOREACH phrase IN ARRAY extremism_phrases
  LOOP
    IF normalized ~ ('(^| )' || phrase || '( |$)') THEN
      RETURN true;
    END IF;
  END LOOP;

  FOREACH token IN ARRAY regexp_split_to_array(normalized, ' ')
  LOOP
    IF token = ANY (extremism_tokens) OR token = ANY (banned) THEN
      RETURN true;
    END IF;
  END LOOP;

  RETURN false;
END;
$$;

-- ---------------------------------------------------------------------------
-- Report reasons and story target type
-- ---------------------------------------------------------------------------
ALTER TABLE public.content_reports DROP CONSTRAINT IF EXISTS content_reports_reason_check;
ALTER TABLE public.content_reports ADD CONSTRAINT content_reports_reason_check
  CHECK (reason IN (
    'Harassment or abuse',
    'Spam',
    'Hate or violence',
    'Sexual content',
    'Scam or fraud',
    'Intellectual property / copyright infringement',
    'Violent extremism or terrorism',
    'AI-generated or fake content',
    'Fake or AI-generated person',
    'Fully AI-generated scene passed off as real work',
    'AI slop / spam promotion',
    'Plagiarized or stolen work',
    'Impersonation',
    'Other'
  ));

ALTER TABLE public.content_reports DROP CONSTRAINT IF EXISTS content_reports_target_type_check;
ALTER TABLE public.content_reports ADD CONSTRAINT content_reports_target_type_check
  CHECK (target_type = ANY (ARRAY[
    'post'::text, 'profile'::text, 'message'::text, 'comment'::text,
    'project'::text, 'stream_message'::text, 'stream'::text, 'event'::text,
    'vouch'::text, 'story'::text
  ]));

-- ---------------------------------------------------------------------------
-- Exact SHA-256 denylist of media already taken down. Not a copyright detector.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.media_upload_hashes (
  sha256 text NOT NULL,
  storage_path text NOT NULL,
  user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (sha256, storage_path)
);

CREATE INDEX IF NOT EXISTS media_upload_hashes_path_idx
  ON public.media_upload_hashes (storage_path);
CREATE INDEX IF NOT EXISTS media_upload_hashes_user_idx
  ON public.media_upload_hashes (user_id);

CREATE TABLE IF NOT EXISTS public.taken_down_media_hashes (
  sha256 text PRIMARY KEY,
  storage_path text,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.media_upload_hashes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.taken_down_media_hashes ENABLE ROW LEVEL SECURITY;

-- No direct table access. Clients use the RPCs below.
REVOKE ALL ON TABLE public.media_upload_hashes FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.taken_down_media_hashes FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.check_taken_down_media_hash(p_sha256 text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_sha256 IS NULL OR length(p_sha256) < 64 THEN
    RETURN false;
  END IF;
  RETURN EXISTS (
    SELECT 1 FROM public.taken_down_media_hashes WHERE sha256 = lower(p_sha256)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.record_media_upload_hash(p_sha256 text, p_storage_path text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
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
$$;

CREATE OR REPLACE FUNCTION public.admin_record_taken_down_from_url(p_url text, p_reason text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.assert_admin();
  IF p_url IS NULL OR btrim(p_url) = '' THEN
    RETURN;
  END IF;
  INSERT INTO public.taken_down_media_hashes (sha256, storage_path, reason)
  SELECT h.sha256, h.storage_path, p_reason
  FROM public.media_upload_hashes h
  WHERE p_url LIKE '%' || h.storage_path || '%'
  ON CONFLICT (sha256) DO NOTHING;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_record_taken_down_for_target(p_target_type text, p_target_id uuid, p_reason text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  url text;
  urls text[];
BEGIN
  PERFORM public.assert_admin();
  IF p_target_type = 'post' AND to_regclass('public.posts') IS NOT NULL THEN
    SELECT media_url, media_urls INTO url, urls FROM public.posts WHERE id = p_target_id;
    PERFORM public.admin_record_taken_down_from_url(url, p_reason);
    IF urls IS NOT NULL THEN
      FOREACH url IN ARRAY urls
      LOOP
        PERFORM public.admin_record_taken_down_from_url(url, p_reason);
      END LOOP;
    END IF;
  ELSIF p_target_type = 'story' AND to_regclass('public.stories') IS NOT NULL THEN
    SELECT media_url INTO url FROM public.stories WHERE id = p_target_id;
    PERFORM public.admin_record_taken_down_from_url(url, p_reason);
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.check_taken_down_media_hash(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.record_media_upload_hash(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_taken_down_media_hash(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_media_upload_hash(text, text) TO authenticated;
REVOKE ALL ON FUNCTION public.admin_record_taken_down_from_url(text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_record_taken_down_for_target(text, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_record_taken_down_from_url(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_record_taken_down_for_target(text, uuid, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- Policy strikes. Three strikes for IP or violent extremism suspends the account.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.content_strikes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  report_id uuid,
  reason text NOT NULL,
  target_type text,
  target_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS content_strikes_user_idx ON public.content_strikes (user_id, created_at DESC);

ALTER TABLE public.content_strikes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.content_strikes FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Admin apply: add story and event arms to the current function body.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_apply_report_target(p_target_type text, p_target_id uuid, p_action text, p_reason text, p_confirm text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  owner_id uuid;
BEGIN
  IF p_action = 'hard_delete' AND p_confirm IS DISTINCT FROM p_target_id::text THEN
    RAISE EXCEPTION 'Hard delete requires a second confirmation of the target id'
      USING ERRCODE = '42501';
  END IF;

  IF p_target_type = 'post' THEN
    SELECT user_id INTO owner_id FROM public.posts WHERE id = p_target_id;
    PERFORM public.admin_moderate_content('post', p_target_id, p_action, p_reason, p_confirm, false);
    RETURN owner_id;
  ELSIF p_target_type = 'comment' AND to_regclass('public.post_comments') IS NOT NULL THEN
    SELECT user_id INTO owner_id FROM public.post_comments WHERE id = p_target_id;
    IF owner_id IS NULL AND NOT EXISTS (SELECT 1 FROM public.post_comments WHERE id = p_target_id) THEN
      RAISE EXCEPTION 'Content not found';
    END IF;
    IF p_action = 'hide' THEN
      UPDATE public.post_comments SET hidden_at = COALESCE(hidden_at, now()) WHERE id = p_target_id;
    ELSIF p_action IN ('remove', 'unhide') THEN
      UPDATE public.post_comments
        SET removed_at = CASE WHEN p_action = 'remove' THEN COALESCE(removed_at, now()) ELSE NULL END,
            hidden_at = CASE WHEN p_action = 'remove' THEN COALESCE(hidden_at, now()) ELSE NULL END
        WHERE id = p_target_id;
    ELSIF p_action = 'restore' THEN
      UPDATE public.post_comments SET removed_at = NULL, hidden_at = NULL WHERE id = p_target_id;
    ELSIF p_action = 'hard_delete' THEN
      DELETE FROM public.post_comments WHERE id = p_target_id;
    END IF;
    RETURN owner_id;
  ELSIF p_target_type = 'message' AND to_regclass('public.messages') IS NOT NULL THEN
    SELECT sender_id INTO owner_id FROM public.messages WHERE id = p_target_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Content not found';
    END IF;
    IF p_action = 'hard_delete' THEN
      DELETE FROM public.messages WHERE id = p_target_id;
    ELSE
      UPDATE public.messages
        SET deleted_at = now(), content = NULL
        WHERE id = p_target_id;
    END IF;
    RETURN owner_id;
  ELSIF p_target_type = 'profile' THEN
    IF p_action = 'hide' THEN
      PERFORM public.admin_set_user_access(p_target_id, 'suspend', p_reason);
    ELSIF p_action = 'remove' THEN
      PERFORM public.admin_remove_user(p_target_id, p_reason, false, NULL);
    ELSIF p_action = 'hard_delete' THEN
      PERFORM public.admin_remove_user(p_target_id, p_reason, true, p_confirm);
    END IF;
    RETURN p_target_id;
  ELSIF p_target_type = 'project' AND to_regclass('public.projects') IS NOT NULL THEN
    SELECT creator_id INTO owner_id FROM public.projects WHERE id = p_target_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Content not found';
    END IF;
    IF p_action = 'hide' THEN
      UPDATE public.projects SET hidden_at = COALESCE(hidden_at, now()) WHERE id = p_target_id;
    ELSIF p_action = 'remove' THEN
      UPDATE public.projects
        SET removed_at = COALESCE(removed_at, now()),
            hidden_at = COALESCE(hidden_at, now())
        WHERE id = p_target_id;
    ELSIF p_action = 'hard_delete' THEN
      DELETE FROM public.projects WHERE id = p_target_id;
    END IF;
    RETURN owner_id;
  ELSIF p_target_type = 'stream' AND to_regclass('public.live_streams') IS NOT NULL THEN
    SELECT host_id INTO owner_id FROM public.live_streams WHERE id = p_target_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Content not found';
    END IF;
    IF p_action = 'hard_delete' THEN
      DELETE FROM public.live_streams WHERE id = p_target_id;
    ELSE
      UPDATE public.live_streams
        SET is_live = false,
            ended_at = COALESCE(ended_at, now()),
            title = CASE WHEN p_action = 'remove' THEN 'Removed' ELSE title END
        WHERE id = p_target_id;
    END IF;
    RETURN owner_id;
  ELSIF p_target_type = 'stream_message' AND to_regclass('public.stream_chat') IS NOT NULL THEN
    SELECT user_id INTO owner_id FROM public.stream_chat WHERE id = p_target_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Content not found';
    END IF;
    IF p_action = 'hard_delete' THEN
      DELETE FROM public.stream_chat WHERE id = p_target_id;
    ELSE
      UPDATE public.stream_chat
        SET removed_at = COALESCE(removed_at, now())
        WHERE id = p_target_id;
    END IF;
    RETURN owner_id;
  ELSIF p_target_type = 'vouch' AND to_regclass('public.project_vouches') IS NOT NULL THEN
    SELECT author_id INTO owner_id FROM public.project_vouches WHERE id = p_target_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Content not found';
    END IF;
    IF p_action = 'hide' THEN
      UPDATE public.project_vouches SET hidden_at = COALESCE(hidden_at, now()) WHERE id = p_target_id;
    ELSIF p_action = 'unhide' OR p_action = 'restore' THEN
      UPDATE public.project_vouches SET hidden_at = NULL WHERE id = p_target_id;
    ELSIF p_action IN ('remove', 'hard_delete') THEN
      DELETE FROM public.project_vouches WHERE id = p_target_id;
    END IF;
    RETURN owner_id;
  ELSIF p_target_type = 'event' AND to_regclass('public.events') IS NOT NULL THEN
    SELECT creator_id INTO owner_id FROM public.events WHERE id = p_target_id;
    PERFORM public.admin_moderate_content('event', p_target_id, p_action, p_reason, p_confirm, false);
    RETURN owner_id;
  ELSIF p_target_type = 'story' AND to_regclass('public.stories') IS NOT NULL THEN
    SELECT user_id INTO owner_id FROM public.stories WHERE id = p_target_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Content not found';
    END IF;
    IF p_action IN ('remove', 'hard_delete') THEN
      DELETE FROM public.stories WHERE id = p_target_id;
    ELSE
      -- Hide expires the story immediately so it leaves the public tray.
      UPDATE public.stories
        SET expires_at = LEAST(expires_at, now())
        WHERE id = p_target_id;
    END IF;
    RETURN owner_id;
  ELSE
    RAISE EXCEPTION 'This report target cannot be moderated that way';
  END IF;
END;
$function$;

-- ---------------------------------------------------------------------------
-- Close the report, record a strike on IP/extremism takedowns, suspend at 3.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_review_report(
  p_report_id uuid,
  p_action text,
  p_reason text DEFAULT NULL,
  p_confirm text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  report public.content_reports;
  owner_id uuid;
  audit_action text;
  strike_count integer;
BEGIN
  PERFORM public.assert_admin();
  SELECT * INTO report FROM public.content_reports WHERE id = p_report_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Report not found';
  END IF;
  IF report.status <> 'open' THEN
    RAISE EXCEPTION 'Report is already closed';
  END IF;

  IF p_action = 'dismiss' THEN
    audit_action := 'report_dismiss';
    UPDATE public.content_reports
      SET status = 'dismissed', reviewed_by = auth.uid(), reviewed_at = now(), updated_at = now()
      WHERE id = p_report_id;
  ELSIF p_action = 'resolve' THEN
    audit_action := 'report_resolve';
    UPDATE public.content_reports
      SET status = 'actioned', reviewed_by = auth.uid(), reviewed_at = now(), updated_at = now()
      WHERE id = p_report_id;
  ELSIF p_action IN ('hide', 'remove', 'hard_delete') THEN
    audit_action := CASE p_action
      WHEN 'hide' THEN 'report_hide'
      WHEN 'remove' THEN 'report_remove'
      ELSE 'report_hard_delete'
    END;
    PERFORM public.admin_record_taken_down_for_target(report.target_type, report.target_id, report.reason);
    owner_id := public.admin_apply_report_target(
      report.target_type,
      report.target_id,
      p_action,
      p_reason,
      p_confirm
    );
    UPDATE public.content_reports
      SET status = 'actioned', reviewed_by = auth.uid(), reviewed_at = now(), updated_at = now()
      WHERE id = p_report_id;

    IF owner_id IS NOT NULL AND report.reason IN (
      'Intellectual property / copyright infringement',
      'Plagiarized or stolen work',
      'Violent extremism or terrorism'
    ) THEN
      INSERT INTO public.content_strikes (user_id, report_id, reason, target_type, target_id)
      VALUES (owner_id, report.id, report.reason, report.target_type, report.target_id);
      SELECT count(*) INTO strike_count FROM public.content_strikes WHERE user_id = owner_id;
      IF strike_count >= 3 AND report.target_type IS DISTINCT FROM 'profile' THEN
        PERFORM public.admin_set_user_access(
          owner_id,
          'suspend',
          'Suspended after three policy strikes'
        );
      END IF;
    END IF;
  ELSE
    RAISE EXCEPTION 'Unknown moderation action';
  END IF;

  PERFORM public.admin_write_audit(
    audit_action,
    COALESCE(owner_id, report.reporter_id),
    COALESCE(p_reason, report.reason),
    jsonb_build_object(
      'report_id', report.id,
      'target_type', report.target_type,
      'target_id', report.target_id,
      'report_reason', report.reason,
      'action', p_action,
      'strike_count', strike_count
    )
  );
END;
$fn$;
