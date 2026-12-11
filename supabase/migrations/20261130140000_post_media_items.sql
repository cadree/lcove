-- Posts: several photos and videos in one post, in order, each with its own
-- focus point and fit.
-- Rollback: supabase/rollbacks/20261130140000_post_media_items.down.sql
--
-- posts.media_items is an ordered JSON array of 1 to 10 items:
--   {"url": "https://...", "type": "photo"|"video", "thumbnail_url": "https://..."|null,
--    "focus_x": 0-100, "focus_y": 0-100, "fit": "cover"|"contain"}
-- NULL means a legacy single-media post. media_url, media_type and (for a
-- video) thumbnail_url always mirror the first item, so older app builds,
-- shares, the profile grid, notifications and the image takedown sweep keep
-- working with one picture. The owner-only update policy already covers
-- reordering after posting.
BEGIN;

ALTER TABLE public.posts ADD COLUMN IF NOT EXISTS media_items jsonb;

CREATE OR REPLACE FUNCTION public.post_media_items_valid(items jsonb, first_url text, first_type text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE
    WHEN items IS NULL THEN true
    WHEN jsonb_typeof(items) <> 'array' THEN false
    WHEN jsonb_array_length(items) NOT BETWEEN 1 AND 10 THEN false
    WHEN (items -> 0 ->> 'url') IS DISTINCT FROM first_url THEN false
    WHEN (items -> 0 ->> 'type') IS DISTINCT FROM first_type THEN false
    ELSE NOT EXISTS (
      SELECT 1
      FROM jsonb_array_elements(items) AS e(item)
      WHERE CASE
        WHEN jsonb_typeof(item) <> 'object' THEN true
        WHEN EXISTS (
          SELECT 1 FROM jsonb_object_keys(item) AS k(key)
          WHERE k.key NOT IN ('url', 'type', 'thumbnail_url', 'focus_x', 'focus_y', 'fit')
        ) THEN true
        WHEN jsonb_typeof(item -> 'url') IS DISTINCT FROM 'string' THEN true
        WHEN (item ->> 'url') !~ '^https://' OR length(item ->> 'url') > 2048 THEN true
        WHEN (item ->> 'type') IS NULL OR (item ->> 'type') NOT IN ('photo', 'video') THEN true
        WHEN item ? 'thumbnail_url'
          AND jsonb_typeof(item -> 'thumbnail_url') NOT IN ('string', 'null') THEN true
        WHEN jsonb_typeof(item -> 'thumbnail_url') = 'string'
          AND ((item ->> 'thumbnail_url') !~ '^https://' OR length(item ->> 'thumbnail_url') > 2048) THEN true
        WHEN jsonb_typeof(item -> 'focus_x') IS DISTINCT FROM 'number' THEN true
        WHEN jsonb_typeof(item -> 'focus_y') IS DISTINCT FROM 'number' THEN true
        WHEN (item ->> 'focus_x')::numeric NOT BETWEEN 0 AND 100 THEN true
        WHEN (item ->> 'focus_y')::numeric NOT BETWEEN 0 AND 100 THEN true
        WHEN (item ->> 'fit') IS NULL OR (item ->> 'fit') NOT IN ('cover', 'contain') THEN true
        ELSE false
      END
    )
  END
$$;
-- Pure shape check with no table access. The CHECK runs it as whoever writes
-- the row, and 20261018211500 revokes EXECUTE on new public functions by
-- default, so without this grant every member's post insert would fail.
GRANT EXECUTE ON FUNCTION public.post_media_items_valid(jsonb, text, text) TO anon, authenticated, service_role;

ALTER TABLE public.posts DROP CONSTRAINT IF EXISTS posts_media_items_shape;
ALTER TABLE public.posts ADD CONSTRAINT posts_media_items_shape
  CHECK (public.post_media_items_valid(media_items, media_url, media_type));

COMMENT ON COLUMN public.posts.media_items IS
  'Ordered photos/videos of a multi-media post (1-10). Item 1 mirrors media_url/media_type. NULL = single legacy post.';

COMMIT;
