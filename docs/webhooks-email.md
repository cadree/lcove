# Email bounce and complaint webhook

1. Apply supabase/migrations/20261227020000_email_and_payment_webhook_events.sql.
2. Create a Resend webhook for https://aykopqinnnssxdhxqruo.supabase.co/functions/v1/resend-webhook.
   Select email.bounced and email.complained. Add email.delivered only if delivery tracking is wanted.
3. Save that webhook's signing secret as the Supabase Edge Function secret RESEND_WEBHOOK_SECRET.
4. Deploy resend-webhook with verify_jwt disabled, as set in supabase/config.toml. The function verifies the Svix signature itself.

Permanent bounces and spam complaints from Ether sender addresses are added to suppressed_emails.
Transient bounces do not suppress an address. Repeated deliveries of the same event are ignored.
