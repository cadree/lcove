-- Rollback for 20261130140000_post_media_items.sql.
-- Drops the item list. Each post keeps its first item in media_url, so
-- multi-photo posts fall back to their first photo or video.
BEGIN;
ALTER TABLE public.posts DROP CONSTRAINT IF EXISTS posts_media_items_shape;
ALTER TABLE public.posts DROP COLUMN IF EXISTS media_items;
DROP FUNCTION IF EXISTS public.post_media_items_valid(jsonb, text, text);
COMMIT;
