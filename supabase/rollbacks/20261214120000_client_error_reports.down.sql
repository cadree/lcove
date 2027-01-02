-- Rollback for 20261214120000_client_error_reports.sql
drop function if exists public.client_error_forward_result(bigint, integer);
drop function if exists public.record_client_error(text, text, text, text, text, text, text, uuid, text, integer);
drop table if exists public.client_error_events;
drop table if exists public.client_error_forwards;
drop table if exists public.client_error_groups;
