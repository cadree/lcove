-- Per-song artist credit on hosted (Ether) tracks.
-- Null means "use the music page display name." A non-empty value overrides it,
-- so a song that is not by that page's artist can show the right name.
-- Owner-only writes stay with the existing exclusive_tracks RLS
-- (Artists can update/insert/delete their own tracks: artist_user_id = auth.uid()).
-- Apply by hand. Rollback: supabase/rollbacks/20261128200000_track_artist_name.down.sql

ALTER TABLE public.exclusive_tracks
  ADD COLUMN IF NOT EXISTS artist_name text;

ALTER TABLE public.exclusive_tracks
  DROP CONSTRAINT IF EXISTS exclusive_tracks_artist_name_len;

ALTER TABLE public.exclusive_tracks
  ADD CONSTRAINT exclusive_tracks_artist_name_len
  CHECK (artist_name IS NULL OR (char_length(btrim(artist_name)) BETWEEN 1 AND 120));
