-- Rollback for 20270101200000_group_chat_invite_links.sql
BEGIN;
DROP TRIGGER IF EXISTS group_chat_invite_clear_removal ON public.conversation_participants;
DROP FUNCTION IF EXISTS public.group_chat_invite_clear_removal();
DROP FUNCTION IF EXISTS public.group_chat_invite_joins_for(uuid);
DROP FUNCTION IF EXISTS public.group_chat_remove_member(uuid, uuid);
DROP FUNCTION IF EXISTS public.group_chat_invite_review(uuid, boolean);
DROP FUNCTION IF EXISTS public.group_chat_invite_requests(uuid);
DROP FUNCTION IF EXISTS public.group_chat_invite_redeem(text);
DROP FUNCTION IF EXISTS public.group_chat_invite_preview(text);
DROP FUNCTION IF EXISTS public.group_chat_invite_regenerate(uuid);
DROP FUNCTION IF EXISTS public.group_chat_invite_revoke(uuid);
DROP FUNCTION IF EXISTS public.group_chat_invite_list(uuid);
DROP FUNCTION IF EXISTS public.group_chat_invite_create(uuid, text, integer, boolean);
DROP FUNCTION IF EXISTS public.group_chat_invite_notify_organizers(uuid, uuid);
DROP FUNCTION IF EXISTS public.group_chat_invite_link_state(public.group_chat_invite_links);
DROP FUNCTION IF EXISTS public.group_chat_invite_root(uuid);
DROP FUNCTION IF EXISTS public.group_chat_invite_client_key();
DROP FUNCTION IF EXISTS public.group_chat_invite_rate_ok(text, integer);
DROP TABLE IF EXISTS public.group_chat_invite_hits;
DROP TABLE IF EXISTS public.group_chat_invite_joins;
DROP TABLE IF EXISTS public.group_chat_invite_removals;
DROP TABLE IF EXISTS public.group_chat_invite_uses;
DROP TABLE IF EXISTS public.group_chat_invite_links;
COMMIT;

CREATE OR REPLACE FUNCTION public.ether_pending_request_guard()
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE path text := current_setting('request.path', true);
BEGIN
  IF auth.role() = 'service_role' OR auth.uid() IS NULL OR public.ether_member_approved() THEN
    RETURN;
  END IF;
  IF path IN (
    '/profiles','/profiles_public','/user_roles','/passions','/skills',
    '/creative_roles','/user_passions','/user_skills','/user_creative_roles',
    '/questionnaire_responses','/rpc/claim_waitlist_invite',
    '/rpc/get_my_membership_vouch_link','/push_subscriptions','/rpc/get_my_member_referral_code','/rpc/send_member_referral_invite',
    '/rpc/preview_member_referral','/rpc/check_taken_down_media_hash','/rpc/record_media_upload_hash'
  ) THEN RETURN; END IF;
  RAISE EXCEPTION 'Your application is awaiting approval.' USING ERRCODE = '42501';
END;
$$;
