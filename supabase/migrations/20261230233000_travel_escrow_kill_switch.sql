-- Server-enforced kill switch for Travel Escrow.
-- Default is OFF (false) so prod keeps working with today's travel rules until Stripe approves escrow/travel.
-- When OFF:
--   - travel-escrow edge function refuses all pledge/charge/transfer/connect actions
--   - travel-escrow-cron edge function (and pg_cron wrapper) is a no-op
--   - creative_trip_member_gate() and enforce_creative_trip_chat() fall back to non-escrow rules
--   - creative_trip_answer() and creative_trip_invite_answer() add travelers directly (no pledge gate)
--   - creative_trip_create() refuses escrow_enabled = true
--   - creative_trip_list(), creative_trip_snapshot(), creative_trip_pledge_preview() mask escrow_enabled as false
--
-- Flip on staging/prod via service_role / SQL editor only:
--   UPDATE public.app_feature_flags SET enabled = true, updated_at = now() WHERE key = 'travel_escrow_enabled';

BEGIN;

CREATE TABLE IF NOT EXISTS public.app_feature_flags (
  key text PRIMARY KEY,
  enabled boolean NOT NULL DEFAULT false,
  note text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.app_feature_flags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_feature_flags FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.app_feature_flags FROM PUBLIC, anon, authenticated;

INSERT INTO public.app_feature_flags (key, enabled, note)
VALUES (
  'travel_escrow_enabled',
  false,
  'Kill switch for Stripe travel escrow. Keep false in prod until Stripe written approval for escrow/travel.'
)
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.is_travel_escrow_enabled()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT coalesce(
    (SELECT enabled FROM public.app_feature_flags WHERE key = 'travel_escrow_enabled'),
    false
  );
$$;

REVOKE ALL ON FUNCTION public.is_travel_escrow_enabled() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_travel_escrow_enabled() TO authenticated, service_role;

-- Update creative_trip_member_gate() to respect the kill switch
CREATE OR REPLACE FUNCTION public.creative_trip_member_gate()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  t public.creative_trips%ROWTYPE;
  req_cents bigint;
BEGIN
  SELECT * INTO t FROM public.creative_trips WHERE id = NEW.trip_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Trip not found'; END IF;
  IF t.organizer_id = NEW.user_id THEN RETURN NEW; END IF;

  IF public.is_travel_escrow_enabled() AND t.escrow_enabled AND coalesce(t.seat_price_cents, 0) > 0 THEN
    req_cents := public.creative_trip_required_pledge_cents(t.seat_price_cents, t.organizer_margin_bps);
    IF NOT EXISTS (
      SELECT 1 FROM public.creative_trip_pledges p
      WHERE p.trip_id = NEW.trip_id
        AND p.user_id = NEW.user_id
        AND p.status IN ('card_saved', 'paid', 'partially_refunded')
        AND p.amount_cents >= req_cents
    ) THEN
      RAISE EXCEPTION 'Save a card and pledge your share before joining this trip';
    END IF;
  END IF;

  IF EXISTS (SELECT 1 FROM public.creative_trip_invites WHERE trip_id = NEW.trip_id AND user_id = NEW.user_id AND status = 'accepted') THEN
    RETURN NEW;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.creative_trip_join_requests WHERE trip_id = NEW.trip_id AND user_id = NEW.user_id AND status = 'approved') THEN
    RAISE EXCEPTION 'Ask to join. The organizer approves new travelers';
  END IF;
  RETURN NEW;
END $$;

-- Update enforce_creative_trip_chat() to fall back to today's rules when kill switch is off
CREATE OR REPLACE FUNCTION public.enforce_creative_trip_chat()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  t public.creative_trips%ROWTYPE;
  closed boolean;
  req_cents bigint;
BEGIN
  SELECT * INTO t FROM public.creative_trips
  WHERE conversation_id = coalesce(NEW.conversation_id, OLD.conversation_id);
  IF NOT FOUND THEN RETURN coalesce(NEW, OLD); END IF;
  closed := t.status IN ('cancelled', 'completed');

  IF TG_OP = 'DELETE' THEN
    IF closed THEN RETURN OLD; END IF;
    IF EXISTS (SELECT 1 FROM public.creative_trip_members WHERE trip_id = t.id AND user_id = OLD.user_id) THEN
      RAISE EXCEPTION 'Leave from the trip planner so the budget can be updated';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'INSERT' AND closed THEN
    RAISE EXCEPTION 'This trip is closed';
  END IF;

  IF public.is_travel_escrow_enabled() AND t.escrow_enabled AND coalesce(t.seat_price_cents, 0) > 0 AND NEW.user_id <> t.organizer_id THEN
    req_cents := public.creative_trip_required_pledge_cents(t.seat_price_cents, t.organizer_margin_bps);
    IF NOT EXISTS (
      SELECT 1 FROM public.creative_trip_pledges p
      WHERE p.trip_id = t.id
        AND p.user_id = NEW.user_id
        AND p.status IN ('card_saved', 'paid', 'partially_refunded')
        AND p.amount_cents >= req_cents
    ) THEN
      RAISE EXCEPTION 'Pledge your share and save a card before entering the trip group chat';
    END IF;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.creative_trip_members WHERE trip_id = t.id AND user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'Join through the trip planner';
  END IF;
  RETURN NEW;
END $$;

-- Update creative_trip_answer() to respect kill switch
CREATE OR REPLACE FUNCTION public.creative_trip_answer(p_trip uuid, p_user uuid, p_approve boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE me uuid := auth.uid(); t public.creative_trips%ROWTYPE;
BEGIN
  SELECT * INTO t FROM public.creative_trips WHERE id = p_trip FOR UPDATE;
  IF NOT FOUND OR t.organizer_id IS DISTINCT FROM me THEN RAISE EXCEPTION 'Only the organizer can answer requests'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.creative_trip_join_requests WHERE trip_id = p_trip AND user_id = p_user AND status = 'pending') THEN
    RAISE EXCEPTION 'Request not found';
  END IF;
  IF NOT coalesce(p_approve, false) THEN
    UPDATE public.creative_trip_join_requests SET status = 'declined', updated_at = now() WHERE trip_id = p_trip AND user_id = p_user;
    RETURN public.creative_trip_snapshot(p_trip);
  END IF;
  IF t.status <> 'planning' OR t.starts_on < current_date OR EXISTS (SELECT 1 FROM public.creative_trip_items WHERE trip_id = p_trip AND receipt_url IS NOT NULL) THEN
    RAISE EXCEPTION 'This trip is no longer accepting travelers';
  END IF;
  IF (SELECT count(*) FROM public.creative_trip_members WHERE trip_id = p_trip) >= t.capacity THEN
    RAISE EXCEPTION 'This trip is full';
  END IF;
  IF EXISTS (SELECT 1 FROM public.creative_trip_members WHERE trip_id = p_trip AND public.either_blocked(p_user, user_id)) THEN
    RAISE EXCEPTION 'This traveler is unavailable';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE user_id = p_user AND onboarding_completed AND access_status IS DISTINCT FROM 'banned' AND NOT coalesce(is_suspended, false)) THEN
    RAISE EXCEPTION 'This traveler is unavailable';
  END IF;

  UPDATE public.creative_trip_join_requests SET status = 'approved', updated_at = now() WHERE trip_id = p_trip AND user_id = p_user;

  IF public.is_travel_escrow_enabled() AND t.escrow_enabled AND coalesce(t.seat_price_cents, 0) > 0 THEN
    INSERT INTO public.creative_trip_audit(trip_id, actor_id, action, revision, details)
    VALUES (p_trip, me, 'approved_pending_pledge', t.revision, jsonb_build_object('user_id', p_user));
    INSERT INTO public.notifications(user_id, type, title, body, data)
    VALUES (
      p_user, 'trip_approved', 'Approved — pledge to enter chat',
      t.title || ' approved your request. Save a card and pledge your share to enter the group chat.',
      jsonb_build_object('path', '/travel?trip=' || t.id, 'trip_id', t.id)
    );
    RETURN public.creative_trip_snapshot(p_trip);
  END IF;

  INSERT INTO public.creative_trip_members(trip_id, user_id) VALUES (p_trip, p_user);
  INSERT INTO public.conversation_participants(conversation_id, user_id) VALUES (t.conversation_id, p_user) ON CONFLICT DO NOTHING;
  UPDATE public.creative_trips SET revision = revision + 1 WHERE id = p_trip RETURNING * INTO t;
  UPDATE public.creative_trip_members SET approved_revision = NULL, pledge_cents = 0 WHERE trip_id = p_trip;
  INSERT INTO public.creative_trip_audit(trip_id, actor_id, action, revision) VALUES (p_trip, me, 'approved_traveler', t.revision);
  INSERT INTO public.notifications(user_id, type, title, body, data)
  VALUES (p_user, 'trip_approved', 'You''re in', t.title || ' approved your request. The group chat is open.',
    jsonb_build_object('path', '/travel?trip=' || t.id, 'trip_id', t.id, 'conversation_id', t.conversation_id));
  RETURN public.creative_trip_snapshot(p_trip);
END $$;

-- Update creative_trip_invite_answer() to respect kill switch
CREATE OR REPLACE FUNCTION public.creative_trip_invite_answer(p_trip uuid, p_accept boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE me uuid := auth.uid(); t public.creative_trips%ROWTYPE; who text;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'Sign in first'; END IF;
  SELECT * INTO t FROM public.creative_trips WHERE id = p_trip FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Trip not found'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.creative_trip_invites WHERE trip_id = p_trip AND user_id = me AND status = 'pending') THEN
    RAISE EXCEPTION 'Invite not found';
  END IF;
  IF NOT coalesce(p_accept, false) THEN
    UPDATE public.creative_trip_invites SET status = 'declined', updated_at = now() WHERE trip_id = p_trip AND user_id = me;
    INSERT INTO public.creative_trip_audit(trip_id, actor_id, action, revision) VALUES (p_trip, me, 'declined_invite', t.revision);
    RETURN jsonb_build_object('status', 'declined');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE user_id = me AND onboarding_completed AND access_status IS DISTINCT FROM 'banned' AND NOT coalesce(is_suspended, false)) THEN
    RAISE EXCEPTION 'Your profile is not eligible to join trips';
  END IF;
  IF t.status <> 'planning' OR t.starts_on < current_date OR EXISTS (SELECT 1 FROM public.creative_trip_items WHERE trip_id = p_trip AND receipt_url IS NOT NULL) THEN
    RAISE EXCEPTION 'This trip is no longer accepting travelers';
  END IF;
  IF (SELECT count(*) FROM public.creative_trip_members WHERE trip_id = p_trip) >= t.capacity THEN
    RAISE EXCEPTION 'This trip is full';
  END IF;
  IF EXISTS (SELECT 1 FROM public.creative_trip_members WHERE trip_id = p_trip AND public.either_blocked(me, user_id)) THEN
    RAISE EXCEPTION 'This trip is unavailable';
  END IF;

  UPDATE public.creative_trip_invites SET status = 'accepted', updated_at = now() WHERE trip_id = p_trip AND user_id = me;

  IF public.is_travel_escrow_enabled() AND t.escrow_enabled AND coalesce(t.seat_price_cents, 0) > 0 THEN
    INSERT INTO public.creative_trip_audit(trip_id, actor_id, action, revision) VALUES (p_trip, me, 'accepted_invite_pending_pledge', t.revision);
    RETURN jsonb_build_object('status', 'pledge_required', 'trip_id', p_trip);
  END IF;

  INSERT INTO public.creative_trip_members(trip_id, user_id) VALUES (p_trip, me);
  INSERT INTO public.conversation_participants(conversation_id, user_id) VALUES (t.conversation_id, me) ON CONFLICT DO NOTHING;
  UPDATE public.creative_trips SET revision = revision + 1 WHERE id = p_trip RETURNING * INTO t;
  UPDATE public.creative_trip_members SET approved_revision = NULL, pledge_cents = 0 WHERE trip_id = p_trip;
  INSERT INTO public.creative_trip_audit(trip_id, actor_id, action, revision) VALUES (p_trip, me, 'accepted_invite', t.revision);
  SELECT coalesce(nullif(trim(display_name), ''), 'A creative') INTO who FROM public.profiles WHERE user_id = me;
  INSERT INTO public.notifications(user_id, type, title, body, data)
  VALUES (t.organizer_id, 'trip_invite_accepted', 'Invite accepted', who || ' joined ' || t.title || '.',
    jsonb_build_object('path', '/travel?trip=' || t.id, 'trip_id', t.id, 'conversation_id', t.conversation_id));
  RETURN public.creative_trip_snapshot(p_trip);
END $$;

-- Update creative_trip_rate() to respect kill switch
CREATE OR REPLACE FUNCTION public.creative_trip_rate(p_trip uuid, p_rating integer, p_comment text DEFAULT '')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  me uuid := auth.uid();
  t public.creative_trips%ROWTYPE;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'Sign in first'; END IF;
  IF p_rating NOT BETWEEN 1 AND 5 THEN RAISE EXCEPTION 'Rating must be between 1 and 5'; END IF;
  SELECT * INTO t FROM public.creative_trips WHERE id = p_trip;
  IF NOT FOUND THEN RAISE EXCEPTION 'Trip not found'; END IF;
  IF t.status <> 'completed' THEN RAISE EXCEPTION 'You can rate the organizer after the trip is completed'; END IF;
  IF me = t.organizer_id THEN RAISE EXCEPTION 'Organizers cannot rate themselves'; END IF;

  IF public.is_travel_escrow_enabled() AND t.escrow_enabled THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.creative_trip_pledges p
      WHERE p.trip_id = p_trip AND p.user_id = me AND p.status IN ('paid', 'partially_refunded')
    ) THEN
      RAISE EXCEPTION 'Only paid travelers can rate this trip';
    END IF;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM public.creative_trip_members m WHERE m.trip_id = p_trip AND m.user_id = me) THEN
      RAISE EXCEPTION 'Only travelers on this trip can rate it';
    END IF;
  END IF;

  INSERT INTO public.creative_trip_ratings (trip_id, rater_id, organizer_id, rating, comment)
  VALUES (p_trip, me, t.organizer_id, p_rating, left(trim(coalesce(p_comment, '')), 1000))
  ON CONFLICT (trip_id, rater_id) DO NOTHING;

  PERFORM public.refresh_organizer_qualification(t.organizer_id);
  RETURN public.creative_trip_snapshot(p_trip);
END $$;

-- Update creative_trip_pledge_preview() to mask escrow when kill switch is off
CREATE OR REPLACE FUNCTION public.creative_trip_pledge_preview(p_trip uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE
  me uuid := auth.uid();
  t public.creative_trips%ROWTYPE;
  can_view boolean := false;
  feature_on boolean := public.is_travel_escrow_enabled();
  effective_escrow boolean := false;
  margin_cents bigint := 0;
  total_cents bigint := 0;
  my_pledge jsonb := NULL;
  org_badge jsonb := NULL;
  org_name text := 'Creative';
  items_json jsonb := '[]'::jsonb;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'Sign in first'; END IF;
  SELECT * INTO t FROM public.creative_trips WHERE id = p_trip;
  IF NOT FOUND THEN RAISE EXCEPTION 'Trip not found'; END IF;

  can_view := (
    t.organizer_id = me
    OR EXISTS (SELECT 1 FROM public.creative_trip_members WHERE trip_id = p_trip AND user_id = me)
    OR EXISTS (SELECT 1 FROM public.creative_trip_invites WHERE trip_id = p_trip AND user_id = me AND status IN ('pending','accepted'))
    OR EXISTS (SELECT 1 FROM public.creative_trip_join_requests WHERE trip_id = p_trip AND user_id = me AND status IN ('pending','approved'))
    OR (t.visibility = 'public' AND t.status = 'planning')
  );
  IF NOT can_view THEN RAISE EXCEPTION 'You do not have access to this trip'; END IF;

  effective_escrow := feature_on AND t.escrow_enabled;
  margin_cents := round(coalesce(t.seat_price_cents, 0)::numeric * coalesce(t.organizer_margin_bps, 0)::numeric / 10000.0)::bigint;
  total_cents := coalesce(t.seat_price_cents, 0) + margin_cents;

  SELECT to_jsonb(p) INTO my_pledge FROM (
    SELECT id, status, base_share_cents, organizer_margin_cents, amount_cents,
           card_brand, card_last4, saved_at, paid_at, grace_deadline_at,
           last_payment_error, refunded_cents
    FROM public.creative_trip_pledges
    WHERE trip_id = p_trip AND user_id = me
  ) p;

  SELECT coalesce(display_name, 'Creative') INTO org_name FROM public.profiles_public WHERE user_id = t.organizer_id;
  org_badge := public.creative_trip_organizer_badge(t.organizer_id);

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', i.id, 'label', i.label, 'estimate_cents', i.estimate_cents, 'quote_url', i.quote_url
  ) ORDER BY i.id), '[]'::jsonb)
  INTO items_json
  FROM public.creative_trip_items i WHERE i.trip_id = p_trip;

  RETURN jsonb_build_object(
    'id', t.id,
    'title', t.title,
    'city_label', t.city_label,
    'starts_on', t.starts_on,
    'ends_on', t.ends_on,
    'capacity', t.capacity,
    'min_travelers', t.min_travelers,
    'notes', t.notes,
    'status', t.status,
    'feature_enabled', feature_on,
    'escrow_enabled', effective_escrow,
    'escrow_status', t.escrow_status,
    'seat_price_cents', t.seat_price_cents,
    'organizer_margin_bps', t.organizer_margin_bps,
    'organizer_margin_cents', margin_cents,
    'total_pledge_cents', total_cents,
    'payment_due_at', t.payment_due_at,
    'booking_deadline_at', t.booking_deadline_at,
    'organizer_id', t.organizer_id,
    'organizer_name', org_name,
    'organizer_qualification', org_badge,
    'items', items_json,
    'my_pledge', my_pledge,
    'is_member', EXISTS (SELECT 1 FROM public.creative_trip_members WHERE trip_id = p_trip AND user_id = me),
    'can_pledge', (
      effective_escrow AND coalesce(t.seat_price_cents, 0) > 0 AND t.organizer_id <> me
      AND t.escrow_status IN ('funding', 'draft')
      AND (
        EXISTS (SELECT 1 FROM public.creative_trip_invites WHERE trip_id = p_trip AND user_id = me AND status IN ('pending','accepted'))
        OR EXISTS (SELECT 1 FROM public.creative_trip_join_requests WHERE trip_id = p_trip AND user_id = me AND status = 'approved')
      )
    )
  );
END $$;

-- Update creative_trip_create() to reject escrow_enabled = true when kill switch is off
CREATE OR REPLACE FUNCTION public.creative_trip_create(p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  snap jsonb;
  tid uuid;
  vis text := coalesce(p_data->>'visibility', 'public');
  v_escrow boolean := coalesce((p_data->>'escrow_enabled')::boolean, false);
  v_seat bigint := NULLIF(p_data->>'seat_price_cents', '')::bigint;
  v_min int := coalesce(NULLIF(p_data->>'min_travelers', '')::integer, 2);
  v_due timestamptz := NULLIF(p_data->>'payment_due_at', '')::timestamptz;
  v_margin int := coalesce(NULLIF(p_data->>'organizer_margin_bps', '')::integer, 0);
BEGIN
  IF vis NOT IN ('public', 'private') THEN RAISE EXCEPTION 'Choose public or private'; END IF;
  IF v_escrow THEN
    IF NOT public.is_travel_escrow_enabled() THEN
      RAISE EXCEPTION 'Travel escrow is currently disabled';
    END IF;
    IF v_seat IS NULL OR v_seat < 100 THEN RAISE EXCEPTION 'Set a per-traveler share of at least $1.00 for escrow trips'; END IF;
    IF v_due IS NULL OR v_due <= now() THEN RAISE EXCEPTION 'Set a future payment due date'; END IF;
    IF v_min < 2 OR v_min > coalesce((p_data->>'capacity')::integer, 20) THEN RAISE EXCEPTION 'Minimum travelers must be between 2 and capacity'; END IF;
  END IF;

  snap := public.creative_trip_action('create', NULL, p_data - 'visibility' - 'escrow_enabled' - 'seat_price_cents' - 'min_travelers' - 'payment_due_at' - 'organizer_margin_bps');
  tid := (snap->>'id')::uuid;

  UPDATE public.creative_trips
  SET visibility = vis,
      escrow_enabled = v_escrow,
      escrow_status = CASE WHEN v_escrow THEN 'funding' ELSE 'draft' END,
      seat_price_cents = CASE WHEN v_escrow THEN v_seat ELSE NULL END,
      min_travelers = CASE WHEN v_escrow THEN v_min ELSE 2 END,
      payment_due_at = CASE WHEN v_escrow THEN v_due ELSE NULL END,
      organizer_margin_bps = CASE WHEN v_escrow THEN v_margin ELSE 0 END
  WHERE id = tid AND organizer_id = auth.uid();

  RETURN public.creative_trip_snapshot(tid);
END $$;

-- Update creative_trip_snapshot() to mask escrow_enabled when kill switch is off
CREATE OR REPLACE FUNCTION public.creative_trip_snapshot(p_trip uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  t public.creative_trips%ROWTYPE;
  result jsonb;
  feature_on boolean := public.is_travel_escrow_enabled();
BEGIN
  SELECT * INTO t FROM public.creative_trips WHERE id = p_trip;
  IF NOT FOUND THEN RAISE EXCEPTION 'Trip not found'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.creative_trip_members WHERE trip_id = p_trip AND user_id = auth.uid()) THEN
    RAISE EXCEPTION 'Join this trip to view its budget';
  END IF;

  WITH totals AS (
    SELECT coalesce(sum(estimate_cents), 0)::bigint total FROM public.creative_trip_items WHERE trip_id = p_trip
  ),
  members AS (
    SELECT m.*, coalesce(p.display_name, 'Creative') display_name,
      (totals.total / count(*) OVER())::bigint
      + CASE WHEN row_number() OVER(ORDER BY m.user_id) <= mod(totals.total, count(*) OVER()) THEN 1 ELSE 0 END share_cents
    FROM public.creative_trip_members m
    CROSS JOIN totals
    LEFT JOIN public.profiles_public p ON p.user_id = m.user_id
    WHERE m.trip_id = p_trip
  ),
  pledges AS (
    SELECT p.id, p.user_id, coalesce(pr.display_name, 'Creative') display_name,
      p.base_share_cents, p.organizer_margin_cents, p.amount_cents,
      p.status, p.card_brand, p.card_last4, p.saved_at, p.paid_at,
      p.grace_deadline_at, p.last_payment_error, p.refunded_cents, p.refunded_at
    FROM public.creative_trip_pledges p
    LEFT JOIN public.profiles_public pr ON pr.user_id = p.user_id
    WHERE p.trip_id = p_trip
  ),
  eligible_voters AS (
    SELECT count(DISTINCT coalesce(p.card_fingerprint, p.user_id::text))::int cnt
    FROM public.creative_trip_pledges p
    WHERE p.trip_id = p_trip AND p.user_id <> t.organizer_id AND p.status IN ('paid', 'partially_refunded')
  ),
  items AS (
    SELECT i.*,
      coalesce((
        SELECT jsonb_agg(jsonb_build_object('user_id', v.user_id, 'approved', v.approved, 'dispute_reason', v.dispute_reason))
        FROM public.creative_receipt_votes v WHERE v.item_id = i.id
      ), '[]'::jsonb) votes,
      (SELECT cnt FROM eligible_voters) eligible_voter_count
    FROM public.creative_trip_items i WHERE i.trip_id = p_trip
  )
  SELECT to_jsonb(t) || jsonb_build_object(
    'escrow_feature_enabled', feature_on,
    'escrow_enabled', (feature_on AND t.escrow_enabled),
    'total_cents', (SELECT total FROM totals),
    'members', (SELECT coalesce(jsonb_agg(to_jsonb(m) ORDER BY user_id), '[]'::jsonb) FROM members m),
    'items', (SELECT coalesce(jsonb_agg(to_jsonb(i) ORDER BY id), '[]'::jsonb) FROM items i),
    'pledges', CASE WHEN feature_on THEN (SELECT coalesce(jsonb_agg(to_jsonb(pl) ORDER BY user_id), '[]'::jsonb) FROM pledges pl) ELSE '[]'::jsonb END,
    'ledger', CASE WHEN feature_on THEN (
      SELECT coalesce(jsonb_agg(to_jsonb(l) ORDER BY id DESC), '[]'::jsonb)
      FROM (
        SELECT id, kind, amount_cents, stripe_object_id, item_id, pledge_id, created_at
        FROM public.creative_trip_escrow_ledger WHERE trip_id = p_trip ORDER BY id DESC LIMIT 50
      ) l
    ) ELSE '[]'::jsonb END,
    'organizer_qualification', public.creative_trip_organizer_badge(t.organizer_id),
    'my_rating', (
      SELECT to_jsonb(r) FROM (
        SELECT rating, comment, created_at FROM public.creative_trip_ratings WHERE trip_id = p_trip AND rater_id = auth.uid()
      ) r
    ),
    'ratings_summary', (
      SELECT jsonb_build_object('count', count(*)::int, 'avg', coalesce(round(avg(rating)::numeric, 2), 0))
      FROM public.creative_trip_ratings WHERE trip_id = p_trip
    ),
    'audit', (
      SELECT coalesce(jsonb_agg(to_jsonb(a) ORDER BY id DESC), '[]'::jsonb)
      FROM (
        SELECT action, actor_id, revision, details, created_at, id
        FROM public.creative_trip_audit WHERE trip_id = p_trip ORDER BY id DESC LIMIT 50
      ) a
    )
  ) INTO result;
  RETURN result;
END $$;

-- Update creative_trip_list() to mask escrow_enabled when kill switch is off
CREATE OR REPLACE FUNCTION public.creative_trip_list(p_city text DEFAULT NULL, p_start date DEFAULT NULL, p_end date DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT coalesce(jsonb_agg(row_to_json(row) ORDER BY starts_on, created_at DESC), '[]'::jsonb) FROM (
    SELECT t.id, t.organizer_id, t.city_key, t.city_label, t.title, t.starts_on, t.ends_on, t.capacity, t.notes, t.status, t.conversation_id, t.created_at,
      t.visibility,
      public.is_travel_escrow_enabled() escrow_feature_enabled,
      (public.is_travel_escrow_enabled() AND t.escrow_enabled) escrow_enabled,
      t.escrow_status, t.seat_price_cents, t.min_travelers, t.payment_due_at, t.booking_deadline_at, t.organizer_margin_bps,
      coalesce(q.qualified_for_margin, false) organizer_qualified,
      coalesce(q.completed_trips_count, 0) organizer_completed_trips,
      coalesce(q.avg_rating, 0) organizer_avg_rating,
      EXISTS (SELECT 1 FROM public.creative_trip_members m WHERE m.trip_id = t.id AND m.user_id = auth.uid()) joined,
      EXISTS (SELECT 1 FROM public.creative_trip_invites i WHERE i.trip_id = t.id AND i.user_id = auth.uid() AND i.status = 'pending') invited,
      (SELECT count(*)::int FROM public.creative_trip_members m WHERE m.trip_id = t.id) member_count,
      (SELECT coalesce(jsonb_agg(jsonb_build_object('user_id', m.user_id, 'display_name', coalesce(p.display_name, 'Creative'))), '[]'::jsonb)
       FROM public.creative_trip_members m LEFT JOIN public.profiles_public p ON p.user_id = m.user_id WHERE m.trip_id = t.id) roster
    FROM public.creative_trips t
    LEFT JOIN public.creative_organizer_qualifications q ON q.user_id = t.organizer_id
    WHERE auth.uid() IS NOT NULL
      AND (
        EXISTS (SELECT 1 FROM public.creative_trip_members WHERE trip_id = t.id AND user_id = auth.uid())
        OR (
          (t.visibility = 'public'
           OR EXISTS (SELECT 1 FROM public.creative_trip_invites WHERE trip_id = t.id AND user_id = auth.uid() AND status IN ('pending','accepted'))
           OR EXISTS (SELECT 1 FROM public.creative_trip_join_requests WHERE trip_id = t.id AND user_id = auth.uid() AND status = 'approved'))
          AND t.status = 'planning' AND t.starts_on >= current_date
          AND EXISTS (SELECT 1 FROM public.profiles_public p WHERE p.user_id = t.organizer_id AND p.access_status IS DISTINCT FROM 'banned' AND NOT coalesce(p.is_suspended, false))
          AND NOT EXISTS (SELECT 1 FROM public.creative_trip_members m WHERE m.trip_id = t.id AND public.either_blocked(auth.uid(), m.user_id))
        )
      )
      AND (p_city IS NULL OR t.city_key = p_city)
      AND (p_start IS NULL OR t.ends_on >= p_start)
      AND (p_end IS NULL OR t.starts_on <= p_end)
  ) row;
$$;

COMMIT;
