-- Unified, idempotent push-first / email-fallback notification pipeline
-- Safe to apply before the site deploys (purely additive schema + triggers).

-- 1. Idempotency key on notifications
ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS dedupe_key text;

DROP INDEX IF EXISTS public.idx_notifications_dedupe_key;
CREATE UNIQUE INDEX idx_notifications_dedupe_key
  ON public.notifications (dedupe_key);

-- 2. New per-type user preference columns (default true)
ALTER TABLE public.notification_preferences
  ADD COLUMN IF NOT EXISTS travel_escrow_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS group_roles_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS mentions_enabled boolean NOT NULL DEFAULT true;

-- 3. Durable notification delivery outbox (one row per notification)
CREATE TABLE IF NOT EXISTS public.notification_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_id uuid NOT NULL UNIQUE REFERENCES public.notifications(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  notification_type text NOT NULL,
  conversation_id uuid,
  push_status text NOT NULL DEFAULT 'pending',
  push_sent_count integer NOT NULL DEFAULT 0,
  push_attempted_at timestamptz,
  email_status text NOT NULL DEFAULT 'pending',
  email_eligible_at timestamptz NOT NULL DEFAULT now(),
  email_processed_at timestamptz,
  email_message_id text,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.notification_outbox ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_notification_outbox_push_pending
  ON public.notification_outbox (push_status, created_at)
  WHERE push_status = 'pending';

CREATE INDEX IF NOT EXISTS idx_notification_outbox_email_pending
  ON public.notification_outbox (email_status, email_eligible_at)
  WHERE email_status = 'pending';

-- 4. Generalized email throttle window table + RPC
CREATE TABLE IF NOT EXISTS public.notification_email_throttle (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  throttle_key text NOT NULL,
  pending_count integer NOT NULL DEFAULT 0,
  last_enqueued_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, throttle_key)
);

ALTER TABLE public.notification_email_throttle ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.claim_notification_email_window(
  p_user_id uuid,
  p_throttle_key text,
  p_window_minutes integer DEFAULT 15
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_send boolean := false;
  v_interval interval := make_interval(mins => GREATEST(1, COALESCE(p_window_minutes, 15)));
BEGIN
  INSERT INTO public.notification_email_throttle AS t (user_id, throttle_key, pending_count, last_enqueued_at)
  VALUES (p_user_id, p_throttle_key, 1, now())
  ON CONFLICT (user_id, throttle_key) DO UPDATE
  SET
    pending_count = CASE
      WHEN t.last_enqueued_at IS NULL OR t.last_enqueued_at <= now() - v_interval
      THEN 1
      ELSE t.pending_count + 1
    END,
    last_enqueued_at = CASE
      WHEN t.last_enqueued_at IS NULL OR t.last_enqueued_at <= now() - v_interval
      THEN now()
      ELSE t.last_enqueued_at
    END
  RETURNING (pending_count = 1) INTO v_send;

  RETURN COALESCE(v_send, false);
END;
$$;

REVOKE ALL ON FUNCTION public.claim_notification_email_window(uuid, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.claim_notification_email_window(uuid, text, integer) TO service_role;

-- 5. Automatically enqueue every new notification into notification_outbox
CREATE OR REPLACE FUNCTION public.enqueue_notification_outbox()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_conv_id uuid := NULL;
  v_conv_text text;
  v_eligible_at timestamptz := now();
BEGIN
  -- Dedicated outbox workers already handle member_application & membership_accepted
  IF NEW.type IN ('member_application', 'membership_accepted') THEN
    RETURN NEW;
  END IF;

  BEGIN
    v_conv_text := NULLIF(trim(COALESCE(NEW.data->>'conversation_id', '')), '');
    IF v_conv_text ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN
      v_conv_id := v_conv_text::uuid;
    END IF;

    -- Give users 2 minutes to read chat messages in-app before sending fallback email
    IF NEW.type = 'message' THEN
      v_eligible_at := now() + interval '2 minutes';
    ELSIF NEW.type = 'mention' THEN
      v_eligible_at := now() + interval '1 minute';
    END IF;

    INSERT INTO public.notification_outbox (
      notification_id,
      user_id,
      notification_type,
      conversation_id,
      email_eligible_at
    )
    VALUES (
      NEW.id,
      NEW.user_id,
      NEW.type,
      v_conv_id,
      v_eligible_at
    )
    ON CONFLICT (notification_id) DO NOTHING;
  EXCEPTION WHEN OTHERS THEN
    NULL; -- Never block the notification insert itself
  END;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notifications_enqueue_outbox ON public.notifications;
CREATE TRIGGER trg_notifications_enqueue_outbox
  AFTER INSERT ON public.notifications
  FOR EACH ROW
  EXECUTE FUNCTION public.enqueue_notification_outbox();

-- 6. Missing event triggers: Group Chat Role Requests & Approvals
CREATE OR REPLACE FUNCTION public.notify_group_role_request()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_requester text;
  v_chat_name text;
BEGIN
  BEGIN
    SELECT COALESCE(NULLIF(trim(display_name), ''), 'Someone') INTO v_requester
    FROM public.profiles WHERE user_id = NEW.user_id;

    SELECT COALESCE(NULLIF(trim(name), ''), 'Group chat') INTO v_chat_name
    FROM public.conversations WHERE id = NEW.conversation_id;

    IF TG_OP = 'INSERT' AND NEW.status = 'pending' THEN
      INSERT INTO public.notifications (user_id, type, title, body, data, dedupe_key)
      SELECT
        cp.user_id,
        'role_request',
        left('Role request in ' || v_chat_name, 120),
        left(v_requester || ' requested the role "' || NEW.role_title || '"', 200),
        jsonb_build_object(
          'conversation_id', NEW.conversation_id,
          'request_id', NEW.id,
          'role_title', NEW.role_title,
          'path', '/messages?chat=' || NEW.conversation_id::text
        ),
        'role_req:' || NEW.id::text || ':' || cp.user_id::text
      FROM public.conversation_participants cp
      WHERE cp.conversation_id = NEW.conversation_id
        AND cp.role IN ('owner', 'moderator')
        AND cp.user_id <> NEW.user_id
        AND COALESCE(cp.is_muted, false) = false
      ON CONFLICT (dedupe_key) DO NOTHING;

    ELSIF TG_OP = 'UPDATE'
      AND OLD.status IS DISTINCT FROM NEW.status
      AND NEW.status IN ('approved', 'rejected') THEN
      INSERT INTO public.notifications (user_id, type, title, body, data, dedupe_key)
      VALUES (
        NEW.user_id,
        CASE WHEN NEW.status = 'approved' THEN 'role_approved' ELSE 'role_rejected' END,
        CASE WHEN NEW.status = 'approved'
          THEN left('Role approved in ' || v_chat_name, 120)
          ELSE left('Role request declined in ' || v_chat_name, 120)
        END,
        CASE WHEN NEW.status = 'approved'
          THEN left('You are now "' || NEW.role_title || '" in ' || v_chat_name, 200)
          ELSE left('Your request for "' || NEW.role_title || '" was not approved', 200)
        END,
        jsonb_build_object(
          'conversation_id', NEW.conversation_id,
          'request_id', NEW.id,
          'role_title', NEW.role_title,
          'status', NEW.status,
          'path', '/messages?chat=' || NEW.conversation_id::text
        ),
        'role_rev:' || NEW.id::text || ':' || NEW.status
      )
      ON CONFLICT (dedupe_key) DO NOTHING;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_group_role_request_notify ON public.group_chat_role_requests;
CREATE TRIGGER trg_group_role_request_notify
  AFTER INSERT OR UPDATE ON public.group_chat_role_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_group_role_request();

-- 7. Missing event triggers: Group Chat Task Claims & Approvals
CREATE OR REPLACE FUNCTION public.notify_group_task_claim()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_claimer text;
  v_chat_name text;
BEGIN
  IF NEW.claim_status IS NOT DISTINCT FROM OLD.claim_status OR NEW.claimed_by IS NULL THEN
    RETURN NEW;
  END IF;

  BEGIN
    SELECT COALESCE(NULLIF(trim(display_name), ''), 'Someone') INTO v_claimer
    FROM public.profiles WHERE user_id = NEW.claimed_by;

    SELECT COALESCE(NULLIF(trim(name), ''), 'Group chat') INTO v_chat_name
    FROM public.conversations WHERE id = NEW.conversation_id;

    IF NEW.claim_status = 'pending' THEN
      INSERT INTO public.notifications (user_id, type, title, body, data, dedupe_key)
      SELECT
        cp.user_id,
        'task_claim',
        left('Task claim in ' || v_chat_name, 120),
        left(v_claimer || ' wants to take "' || NEW.title || '"', 200),
        jsonb_build_object(
          'conversation_id', NEW.conversation_id,
          'item_id', NEW.id,
          'path', '/messages?chat=' || NEW.conversation_id::text
        ),
        'task_claim:' || NEW.id::text || ':' || NEW.claimed_by::text || ':' || cp.user_id::text
      FROM public.conversation_participants cp
      WHERE cp.conversation_id = NEW.conversation_id
        AND cp.role IN ('owner', 'moderator')
        AND cp.user_id <> NEW.claimed_by
        AND COALESCE(cp.is_muted, false) = false
      ON CONFLICT (dedupe_key) DO NOTHING;

    ELSIF NEW.claim_status IN ('approved', 'rejected') THEN
      INSERT INTO public.notifications (user_id, type, title, body, data, dedupe_key)
      VALUES (
        NEW.claimed_by,
        'task_claim_reviewed',
        CASE WHEN NEW.claim_status = 'approved'
          THEN left('Task approved in ' || v_chat_name, 120)
          ELSE left('Task claim declined in ' || v_chat_name, 120)
        END,
        CASE WHEN NEW.claim_status = 'approved'
          THEN left('You were approved for "' || NEW.title || '"', 200)
          ELSE left('Your claim for "' || NEW.title || '" was not approved', 200)
        END,
        jsonb_build_object(
          'conversation_id', NEW.conversation_id,
          'item_id', NEW.id,
          'status', NEW.claim_status,
          'path', '/messages?chat=' || NEW.conversation_id::text
        ),
        'task_claim_rev:' || NEW.id::text || ':' || NEW.claimed_by::text || ':' || NEW.claim_status
      )
      ON CONFLICT (dedupe_key) DO NOTHING;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_group_task_claim_notify ON public.group_chat_board_items;
CREATE TRIGGER trg_group_task_claim_notify
  AFTER UPDATE ON public.group_chat_board_items
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_group_task_claim();

-- 8. Missing event trigger: Sub-chat created (notify parent organizers/co-organizers)
CREATE OR REPLACE FUNCTION public.notify_subchat_created()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_creator text;
  v_parent_name text;
BEGIN
  IF NEW.parent_conversation_id IS NULL THEN
    RETURN NEW;
  END IF;

  BEGIN
    SELECT COALESCE(NULLIF(trim(display_name), ''), 'Someone') INTO v_creator
    FROM public.profiles WHERE user_id = NEW.created_by;

    SELECT COALESCE(NULLIF(trim(name), ''), 'Group chat') INTO v_parent_name
    FROM public.conversations WHERE id = NEW.parent_conversation_id;

    INSERT INTO public.notifications (user_id, type, title, body, data, dedupe_key)
    SELECT
      cp.user_id,
      'subchat_created',
      left('New sub-chat in ' || v_parent_name, 120),
      left(v_creator || ' started "' || COALESCE(NULLIF(trim(NEW.name), ''), 'Sub-chat') || '"', 200),
      jsonb_build_object(
        'conversation_id', NEW.id,
        'parent_conversation_id', NEW.parent_conversation_id,
        'path', '/messages?chat=' || NEW.id::text
      ),
      'subchat_created:' || NEW.id::text || ':' || cp.user_id::text
    FROM public.conversation_participants cp
    WHERE cp.conversation_id = NEW.parent_conversation_id
      AND cp.role IN ('owner', 'moderator')
      AND cp.user_id IS DISTINCT FROM NEW.created_by
      AND COALESCE(cp.is_muted, false) = false
    ON CONFLICT (dedupe_key) DO NOTHING;
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_subchat_created_notify ON public.conversations;
CREATE TRIGGER trg_subchat_created_notify
  AFTER INSERT ON public.conversations
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_subchat_created();

-- 9. Missing event trigger: Trip Join Request
CREATE OR REPLACE FUNCTION public.notify_trip_join_request()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_requester text;
  v_trip record;
BEGIN
  IF NEW.status <> 'pending' THEN
    RETURN NEW;
  END IF;

  BEGIN
    SELECT id, organizer_id, title, conversation_id INTO v_trip
    FROM public.creative_trips WHERE id = NEW.trip_id;
    IF v_trip.organizer_id IS NULL OR v_trip.organizer_id = NEW.user_id THEN
      RETURN NEW;
    END IF;

    SELECT COALESCE(NULLIF(trim(display_name), ''), 'Someone') INTO v_requester
    FROM public.profiles WHERE user_id = NEW.user_id;

    INSERT INTO public.notifications (user_id, type, title, body, data, dedupe_key)
    VALUES (
      v_trip.organizer_id,
      'trip_join_request',
      left('Trip join request · ' || COALESCE(v_trip.title, 'Trip'), 120),
      left(v_requester || ' asked to join your trip', 200),
      jsonb_build_object(
        'trip_id', NEW.trip_id,
        'conversation_id', v_trip.conversation_id,
        'requester_id', NEW.user_id,
        'path', '/travel'
      ),
      'trip_join_req:' || NEW.trip_id::text || ':' || NEW.user_id::text
    )
    ON CONFLICT (dedupe_key) DO NOTHING;
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_trip_join_request_notify ON public.creative_trip_join_requests;
CREATE TRIGGER trg_trip_join_request_notify
  AFTER INSERT ON public.creative_trip_join_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_trip_join_request();

-- 10. Missing event trigger: Travel Escrow Ledger Events
CREATE OR REPLACE FUNCTION public.notify_travel_escrow_ledger()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_trip record;
  v_pledge record;
  v_traveler_name text;
  v_amount text;
BEGIN
  BEGIN
    SELECT id, organizer_id, title, conversation_id INTO v_trip
    FROM public.creative_trips WHERE id = NEW.trip_id;
    IF v_trip.id IS NULL THEN
      RETURN NEW;
    END IF;

    v_amount := '$' || trim(to_char(COALESCE(NEW.amount_cents, 0)::numeric / 100.0, 'FM999999990.00'));

    IF NEW.pledge_id IS NOT NULL THEN
      SELECT id, user_id INTO v_pledge
      FROM public.creative_trip_pledges WHERE id = NEW.pledge_id;
      IF v_pledge.user_id IS NOT NULL THEN
        SELECT COALESCE(NULLIF(trim(display_name), ''), 'A traveler') INTO v_traveler_name
        FROM public.profiles WHERE user_id = v_pledge.user_id;
      END IF;
    END IF;

    IF NEW.kind = 'setup_saved' AND v_pledge.user_id IS NOT NULL THEN
      INSERT INTO public.notifications (user_id, type, title, body, data, dedupe_key)
      VALUES (
        v_pledge.user_id,
        'trip_escrow',
        left('Pledge saved · ' || COALESCE(v_trip.title, 'Trip'), 120),
        left('Your card is saved for ' || v_amount || '. Nothing is charged until the payment due date.', 200),
        jsonb_build_object('trip_id', NEW.trip_id, 'conversation_id', v_trip.conversation_id, 'escrow_kind', NEW.kind, 'path', '/travel'),
        'escrow_ledger:' || NEW.id::text || ':' || v_pledge.user_id::text
      )
      ON CONFLICT (dedupe_key) DO NOTHING;

      IF v_trip.organizer_id IS NOT NULL AND v_trip.organizer_id <> v_pledge.user_id THEN
        INSERT INTO public.notifications (user_id, type, title, body, data, dedupe_key)
        VALUES (
          v_trip.organizer_id,
          'trip_escrow',
          left('New pledge · ' || COALESCE(v_trip.title, 'Trip'), 120),
          left(COALESCE(v_traveler_name, 'A traveler') || ' pledged ' || v_amount, 200),
          jsonb_build_object('trip_id', NEW.trip_id, 'conversation_id', v_trip.conversation_id, 'escrow_kind', NEW.kind, 'path', '/travel'),
          'escrow_ledger:' || NEW.id::text || ':' || v_trip.organizer_id::text
        )
        ON CONFLICT (dedupe_key) DO NOTHING;
      END IF;

    ELSIF NEW.kind = 'charge' AND v_pledge.user_id IS NOT NULL THEN
      INSERT INTO public.notifications (user_id, type, title, body, data, dedupe_key)
      VALUES (
        v_pledge.user_id,
        'trip_escrow',
        left('Trip payment received · ' || COALESCE(v_trip.title, 'Trip'), 120),
        left('Your card was charged ' || v_amount || ' and is held until receipts are signed off.', 200),
        jsonb_build_object('trip_id', NEW.trip_id, 'conversation_id', v_trip.conversation_id, 'escrow_kind', NEW.kind, 'path', '/travel'),
        'escrow_ledger:' || NEW.id::text || ':' || v_pledge.user_id::text
      )
      ON CONFLICT (dedupe_key) DO NOTHING;

    ELSIF NEW.kind = 'charge_failed' AND v_pledge.user_id IS NOT NULL THEN
      INSERT INTO public.notifications (user_id, type, title, body, data, dedupe_key)
      VALUES (
        v_pledge.user_id,
        'trip_escrow',
        left('Action needed: payment failed · ' || COALESCE(v_trip.title, 'Trip'), 120),
        left('Your ' || v_amount || ' trip payment declined. Update your card within 48 hours to keep your spot.', 200),
        jsonb_build_object('trip_id', NEW.trip_id, 'conversation_id', v_trip.conversation_id, 'escrow_kind', NEW.kind, 'path', '/travel'),
        'escrow_ledger:' || NEW.id::text || ':' || v_pledge.user_id::text
      )
      ON CONFLICT (dedupe_key) DO NOTHING;

    ELSIF NEW.kind = 'forfeit' AND v_pledge.user_id IS NOT NULL THEN
      INSERT INTO public.notifications (user_id, type, title, body, data, dedupe_key)
      VALUES (
        v_pledge.user_id,
        'trip_escrow',
        left('Spot released · ' || COALESCE(v_trip.title, 'Trip'), 120),
        'Your 48-hour payment window expired, so your spot in this trip was released.',
        jsonb_build_object('trip_id', NEW.trip_id, 'conversation_id', v_trip.conversation_id, 'escrow_kind', NEW.kind, 'path', '/travel'),
        'escrow_ledger:' || NEW.id::text || ':' || v_pledge.user_id::text
      )
      ON CONFLICT (dedupe_key) DO NOTHING;

    ELSIF NEW.kind IN ('transfer', 'margin_transfer') AND v_trip.organizer_id IS NOT NULL THEN
      INSERT INTO public.notifications (user_id, type, title, body, data, dedupe_key)
      VALUES (
        v_trip.organizer_id,
        'trip_escrow',
        left('Payout sent · ' || COALESCE(v_trip.title, 'Trip'), 120),
        left(v_amount || ' was transferred to your payout account after group sign-off.', 200),
        jsonb_build_object('trip_id', NEW.trip_id, 'conversation_id', v_trip.conversation_id, 'escrow_kind', NEW.kind, 'path', '/travel'),
        'escrow_ledger:' || NEW.id::text || ':' || v_trip.organizer_id::text
      )
      ON CONFLICT (dedupe_key) DO NOTHING;

    ELSIF NEW.kind = 'refund' AND v_pledge.user_id IS NOT NULL THEN
      INSERT INTO public.notifications (user_id, type, title, body, data, dedupe_key)
      VALUES (
        v_pledge.user_id,
        'trip_escrow',
        left('Refund issued · ' || COALESCE(v_trip.title, 'Trip'), 120),
        left(v_amount || ' was refunded back to your card for unapproved trip funds.', 200),
        jsonb_build_object('trip_id', NEW.trip_id, 'conversation_id', v_trip.conversation_id, 'escrow_kind', NEW.kind, 'path', '/travel'),
        'escrow_ledger:' || NEW.id::text || ':' || v_pledge.user_id::text
      )
      ON CONFLICT (dedupe_key) DO NOTHING;

    ELSIF NEW.kind = 'dispute_hold' AND v_trip.organizer_id IS NOT NULL THEN
      INSERT INTO public.notifications (user_id, type, title, body, data, dedupe_key)
      VALUES (
        v_trip.organizer_id,
        'trip_escrow',
        left('Dispute hold · ' || COALESCE(v_trip.title, 'Trip'), 120),
        'A payout is on hold due to a payment dispute. Check the trip escrow panel.',
        jsonb_build_object('trip_id', NEW.trip_id, 'conversation_id', v_trip.conversation_id, 'escrow_kind', NEW.kind, 'path', '/travel'),
        'escrow_ledger:' || NEW.id::text || ':' || v_trip.organizer_id::text
      )
      ON CONFLICT (dedupe_key) DO NOTHING;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_travel_escrow_ledger_notify ON public.creative_trip_escrow_ledger;
CREATE TRIGGER trg_travel_escrow_ledger_notify
  AFTER INSERT ON public.creative_trip_escrow_ledger
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_travel_escrow_ledger();

-- 11. Missing event trigger: Travel Escrow Receipt Uploaded (24h group vote)
CREATE OR REPLACE FUNCTION public.notify_travel_receipt_uploaded()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_trip record;
  v_amount text;
BEGIN
  IF NEW.receipt_url IS NULL THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.receipt_url IS NOT NULL THEN
    RETURN NEW;
  END IF;

  BEGIN
    SELECT id, title, conversation_id INTO v_trip
    FROM public.creative_trips WHERE id = NEW.trip_id;
    IF v_trip.id IS NULL THEN
      RETURN NEW;
    END IF;

    v_amount := '$' || trim(to_char(COALESCE(NEW.actual_cents, NEW.estimate_cents, 0)::numeric / 100.0, 'FM999999990.00'));

    INSERT INTO public.notifications (user_id, type, title, body, data, dedupe_key)
    SELECT
      p.user_id,
      'trip_escrow',
      left('Vote on receipt · ' || COALESCE(v_trip.title, 'Trip'), 120),
      left('Receipt uploaded for "' || COALESCE(NEW.label, 'trip expense') || '" (' || v_amount || '). You have 24 hours to sign off.', 200),
      jsonb_build_object(
        'trip_id', NEW.trip_id,
        'item_id', NEW.id,
        'conversation_id', v_trip.conversation_id,
        'escrow_kind', 'receipt_uploaded',
        'path', '/travel'
      ),
      'escrow_receipt:' || NEW.id::text || ':' || p.user_id::text
    FROM public.creative_trip_pledges p
    WHERE p.trip_id = NEW.trip_id
      AND p.status = 'paid'
      AND p.user_id IS DISTINCT FROM NEW.purchased_by
    ON CONFLICT (dedupe_key) DO NOTHING;
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_travel_receipt_uploaded_notify ON public.creative_trip_items;
CREATE TRIGGER trg_travel_receipt_uploaded_notify
  AFTER INSERT OR UPDATE ON public.creative_trip_items
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_travel_receipt_uploaded();
