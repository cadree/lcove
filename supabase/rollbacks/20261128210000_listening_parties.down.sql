-- Undo 20261128210000_listening_parties.sql
DROP FUNCTION IF EXISTS public.end_listening_party(uuid);
DROP FUNCTION IF EXISTS public.listening_party_view(uuid);
DROP FUNCTION IF EXISTS public.party_track_path(uuid, uuid);
DROP FUNCTION IF EXISTS public.create_listening_party(uuid[], uuid[], text, uuid);
DROP TABLE IF EXISTS public.listening_party_guests;
DROP FUNCTION IF EXISTS public.listening_party_open(public.listening_parties);
DROP TABLE IF EXISTS public.listening_parties;
DROP FUNCTION IF EXISTS public.listening_party_member(uuid);
