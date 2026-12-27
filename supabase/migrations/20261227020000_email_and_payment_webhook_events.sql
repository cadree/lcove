-- Resend bounces and complaints suppress future email.
-- Stripe disputes and reversed transfers are kept for manual review.
-- No notifications are sent and no money is moved automatically.
-- Rollback: supabase/rollbacks/20261227020000_email_and_payment_webhook_events.down.sql
BEGIN;

CREATE TABLE IF NOT EXISTS public.processed_email_webhook_events (
  event_id text PRIMARY KEY,
  event_type text NOT NULL,
  processed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.processed_email_webhook_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.processed_email_webhook_events FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.processed_email_webhook_events TO service_role;

CREATE OR REPLACE FUNCTION public.record_resend_suppression(
  p_event_id text,
  p_event_type text,
  p_email_id text,
  p_recipients text[]
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_reason text;
  v_email text;
  v_inserted integer;
  v_count integer := 0;
BEGIN
  IF p_event_id IS NULL OR p_event_id = '' OR p_email_id IS NULL OR p_email_id = ''
     OR p_event_type IS NULL OR p_event_type NOT IN ('email.bounced','email.complained')
     OR p_recipients IS NULL OR cardinality(p_recipients) = 0 THEN
    RAISE EXCEPTION 'Invalid email webhook event' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.processed_email_webhook_events(event_id,event_type)
  VALUES (p_event_id,p_event_type) ON CONFLICT (event_id) DO NOTHING;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  IF v_inserted = 0 THEN
    RETURN jsonb_build_object('ok',true,'duplicate',true);
  END IF;

  v_reason := CASE WHEN p_event_type = 'email.complained' THEN 'complaint' ELSE 'bounce' END;
  FOR v_email IN
    SELECT DISTINCT lower(btrim(x)) FROM unnest(p_recipients) AS x
    WHERE x IS NOT NULL AND btrim(x) <> ''
  LOOP
    -- Keep an existing suppression, including a user's unsubscribe.
    INSERT INTO public.suppressed_emails(email,reason,metadata)
    VALUES (v_email,v_reason,jsonb_build_object('source','resend','email_id',p_email_id))
    ON CONFLICT (email) DO NOTHING;

    INSERT INTO public.email_send_log(message_id,template_name,recipient_email,status,error_message,metadata)
    VALUES (
      p_email_id,'system',v_email,
      CASE WHEN v_reason = 'complaint' THEN 'complained' ELSE 'bounced' END,
      CASE WHEN v_reason = 'complaint' THEN 'Spam complaint reported by Resend'
           ELSE 'Permanent bounce reported by Resend' END,
      jsonb_build_object('source','resend','event_id',p_event_id)
    );
    v_count := v_count + 1;
  END LOOP;
  RETURN jsonb_build_object('ok',true,'suppressed',v_count);
END;
$$;
REVOKE ALL ON FUNCTION public.record_resend_suppression(text,text,text,text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_resend_suppression(text,text,text,text[]) TO service_role;

CREATE TABLE IF NOT EXISTS public.stripe_payment_issues (
  object_id text PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('dispute','transfer_reversal')),
  status text NOT NULL,
  amount_cents bigint NOT NULL,
  currency text,
  stripe_charge_id text,
  stripe_payment_intent_id text,
  reason text,
  response_due_at timestamptz,
  related_records jsonb NOT NULL DEFAULT '[]'::jsonb,
  livemode boolean NOT NULL DEFAULT false,
  last_event_id text NOT NULL,
  last_event_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS stripe_payment_issues_updated_idx ON public.stripe_payment_issues(updated_at DESC);
ALTER TABLE public.stripe_payment_issues ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.stripe_payment_issues FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.stripe_payment_issues TO service_role;
GRANT SELECT ON public.stripe_payment_issues TO authenticated;
DROP POLICY IF EXISTS "Admins read Stripe payment issues" ON public.stripe_payment_issues;
CREATE POLICY "Admins read Stripe payment issues" ON public.stripe_payment_issues
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'admin'));

CREATE OR REPLACE FUNCTION public.record_stripe_payment_issue(p_event jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_type text := p_event ->> 'type';
  v_obj jsonb := p_event #> '{data,object}';
  v_kind text;
  v_status text;
  v_related jsonb := '[]'::jsonb;
  v_part jsonb;
  v_map record;
  v_pi text := p_event ->> 'payment_intent_id';
  v_charge text := p_event ->> 'charge_id';
  v_sessions text[] := ARRAY(SELECT jsonb_array_elements_text(coalesce(p_event -> 'session_ids','[]'::jsonb)));
  v_invoices text[] := ARRAY(SELECT jsonb_array_elements_text(coalesce(p_event -> 'invoice_ids','[]'::jsonb)));
  v_subs text[] := ARRAY(SELECT jsonb_array_elements_text(coalesce(p_event -> 'subscription_ids','[]'::jsonb)));
  v_values text[];
  v_amount bigint;
  v_at timestamptz;
  v_due timestamptz;
  v_payout public.payouts%ROWTYPE;
BEGIN
  IF v_type IN ('charge.dispute.created','charge.dispute.closed') THEN
    v_kind := 'dispute';
  ELSIF v_type = 'transfer.reversed' THEN
    v_kind := 'transfer_reversal';
  ELSE
    RAISE EXCEPTION 'Unsupported payment issue event' USING ERRCODE = '22023';
  END IF;
  IF v_obj ->> 'id' IS NULL THEN
    RAISE EXCEPTION 'Missing Stripe object' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('stripe-payment-issue:' || (v_obj ->> 'id'),0));
  v_at := to_timestamp((p_event ->> 'created')::double precision);
  IF v_at IS NULL THEN RAISE EXCEPTION 'Missing Stripe event time' USING ERRCODE = '22023'; END IF;

  IF v_kind = 'dispute' THEN
    -- The Stripe account is shared. Store only payments that belong to Ether.
    FOR v_map IN
      SELECT * FROM (VALUES
        ('community_fund_fees','stripe_payment_intent_id'),
        ('community_fund_fees','stripe_session_id'),
        ('community_fund_fees','stripe_invoice_id'),
        ('contact_invoices','stripe_session_id'),
        ('donations','stripe_payment_intent_id'),
        ('donations','stripe_session_id'),
        ('donations','stripe_invoice_id'),
        ('donations','stripe_subscription_id'),
        ('escrow_holdings','stripe_payment_intent_id'),
        ('exclusive_track_purchases','stripe_payment_intent_id'),
        ('exclusive_track_purchases','stripe_session_id'),
        ('project_milestones','stripe_payment_intent_id'),
        ('store_orders','stripe_payment_intent_id'),
        ('stream_gifts','stripe_session_id'),
        ('studio_bookings','stripe_payment_intent_id'),
        ('ticket_orders','stripe_payment_intent_id'),
        ('ticket_orders','stripe_session_id'),
        ('transactions','stripe_payment_intent_id'),
        ('transactions','stripe_charge_id'),
        ('membership_contributions','stripe_invoice_id'),
        ('memberships','stripe_subscription_id'),
        ('artist_subscriptions','stripe_subscription_id'),
        ('network_subscriptions','stripe_subscription_id')
      ) AS m(table_name,column_name)
    LOOP
      v_values := CASE v_map.column_name
        WHEN 'stripe_payment_intent_id' THEN array_remove(ARRAY[v_pi],NULL)
        WHEN 'stripe_charge_id' THEN array_remove(ARRAY[v_charge],NULL)
        WHEN 'stripe_session_id' THEN v_sessions
        WHEN 'stripe_invoice_id' THEN v_invoices
        WHEN 'stripe_subscription_id' THEN v_subs
      END;
      IF cardinality(v_values) > 0 THEN
        EXECUTE format(
          'SELECT coalesce(jsonb_agg(jsonb_build_object(''table'',%L,''id'',id)),''[]''::jsonb) FROM public.%I WHERE %I = ANY($1)',
          v_map.table_name,v_map.table_name,v_map.column_name
        ) INTO v_part USING v_values;
        v_related := v_related || v_part;
      END IF;
    END LOOP;
    v_amount := coalesce((v_obj ->> 'amount')::bigint,0);
    v_status := coalesce(v_obj ->> 'status','unknown');
    IF v_obj #>> '{evidence_details,due_by}' IS NOT NULL THEN
      v_due := to_timestamp((v_obj #>> '{evidence_details,due_by}')::double precision);
    END IF;
  ELSE
    SELECT * INTO v_payout FROM public.payouts
    WHERE stripe_transfer_id = v_obj ->> 'id'
       OR (stripe_transfer_id IS NULL AND id::text = v_obj #>> '{metadata,payout_id}')
    FOR UPDATE;
    IF FOUND THEN
      v_related := jsonb_build_array(jsonb_build_object('table','payouts','id',v_payout.id));
      v_amount := coalesce((v_obj ->> 'amount_reversed')::bigint,0);
      v_status := CASE WHEN (v_obj ->> 'reversed')::boolean OR v_amount >= coalesce((v_obj ->> 'amount')::bigint,0)
                       THEN 'reversed' ELSE 'partially_reversed' END;
      IF v_status = 'reversed' THEN
        UPDATE public.payouts
        SET status = 'failed',
            stripe_transfer_id = v_obj ->> 'id',
            error_message = coalesce(error_message,'Stripe transfer was reversed. Review credits before paying again.')
        WHERE id = v_payout.id AND status IN ('pending','processing','completed');
      END IF;
    END IF;
  END IF;

  IF jsonb_array_length(v_related) = 0 THEN
    RETURN jsonb_build_object('recorded',false);
  END IF;

  SELECT coalesce(jsonb_agg(DISTINCT x),'[]'::jsonb) INTO v_related
  FROM jsonb_array_elements(v_related) AS x;

  INSERT INTO public.stripe_payment_issues AS i (
    object_id,kind,status,amount_cents,currency,stripe_charge_id,stripe_payment_intent_id,
    reason,response_due_at,related_records,livemode,last_event_id,last_event_at
  ) VALUES (
    v_obj ->> 'id',v_kind,v_status,v_amount,v_obj ->> 'currency',v_charge,v_pi,
    v_obj ->> 'reason',v_due,v_related,coalesce((p_event ->> 'livemode')::boolean,false),
    p_event ->> 'id',v_at
  )
  ON CONFLICT (object_id) DO UPDATE SET
    status = excluded.status,
    amount_cents = excluded.amount_cents,
    reason = excluded.reason,
    response_due_at = excluded.response_due_at,
    related_records = excluded.related_records,
    last_event_id = excluded.last_event_id,
    last_event_at = excluded.last_event_at,
    updated_at = now()
  WHERE excluded.last_event_at >= i.last_event_at
    AND NOT (v_type = 'charge.dispute.created' AND i.status IN ('won','lost','warning_closed','prevented'))
    AND NOT (i.kind = 'transfer_reversal' AND (i.status = 'reversed' OR excluded.amount_cents < i.amount_cents));

  RETURN jsonb_build_object('recorded',true);
END;
$$;
REVOKE ALL ON FUNCTION public.record_stripe_payment_issue(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_stripe_payment_issue(jsonb) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
