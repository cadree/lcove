-- Redeploy the previous webhook functions before rolling back.
-- Existing email suppressions and payout states are intentionally preserved.
BEGIN;
DROP FUNCTION IF EXISTS public.record_resend_suppression(text,text,text,text[]);
DROP FUNCTION IF EXISTS public.record_stripe_payment_issue(jsonb);
DROP TABLE IF EXISTS public.processed_email_webhook_events;
DROP TABLE IF EXISTS public.stripe_payment_issues;
NOTIFY pgrst, 'reload schema';
COMMIT;
