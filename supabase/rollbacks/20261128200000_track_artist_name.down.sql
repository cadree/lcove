-- Undo 20261128200000_track_artist_name.sql
ALTER TABLE public.exclusive_tracks DROP CONSTRAINT IF EXISTS exclusive_tracks_artist_name_len;
ALTER TABLE public.exclusive_tracks DROP COLUMN IF EXISTS artist_name;
