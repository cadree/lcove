-- Travel Escrow, Pledge-Gated Chat, 48h Receipt Verification, Auto-Refund & Organizer Qualification
-- Stripe TEST mode / Separate Charges and Transfers + SetupIntent at pledge.
BEGIN;

-- 1. Private storage bucket for immutable trip receipts (max 10 MB, PDF/PNG/JPEG/WebP)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'trip-receipts',
  'trip-receipts',
  false,
  10485760,
  ARRAY['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

-- 2. Extend creative_trips with escrow & organizer margin fields
ALTER TABLE public.creative_trips
  ADD COLUMN IF NOT EXISTS escrow_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS escrow_status text NOT NULL DEFAULT 'draft'
    CHECK (escrow_status IN (
      'draft','funding','charging','booking_window','signoff_window',
      'booked','disputed','releasing','completed','refunding','refunded',
      'cancelled_unfunded','cancelled'
    )),
  ADD COLUMN IF NOT EXISTS seat_price_cents bigint
    CHECK (seat_price_cents IS NULL OR seat_price_cents BETWEEN 100 AND 100000000),
  ADD COLUMN IF NOT EXISTS min_travelers integer NOT NULL DEFAULT 2
    CHECK (min_travelers BETWEEN 2 AND 20),
  ADD COLUMN IF NOT EXISTS payment_due_at timestamptz,
  ADD COLUMN IF NOT EXISTS booking_deadline_at timestamptz,
  ADD COLUMN IF NOT EXISTS signoff_deadline_at timestamptz,
  ADD COLUMN IF NOT EXISTS organizer_margin_bps integer NOT NULL DEFAULT 0
    CHECK (organizer_margin_bps = 0 OR organizer_margin_bps BETWEEN 1000 AND 1500);

-- 3. Extend creative_trip_items with immutable receipt verification & transfer tracking
ALTER TABLE public.creative_trip_items
  ADD COLUMN IF NOT EXISTS receipt_sha256 text,
  ADD COLUMN IF NOT EXISTS vendor_name text CHECK (vendor_name IS NULL OR length(vendor_name) BETWEEN 1 AND 120),
  ADD COLUMN IF NOT EXISTS booking_reference text CHECK (booking_reference IS NULL OR length(booking_reference) BETWEEN 1 AND 120),
  ADD COLUMN IF NOT EXISTS booked_starts_on date,
  ADD COLUMN IF NOT EXISTS booked_ends_on date,
  ADD COLUMN IF NOT EXISTS is_refundable boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS receipt_uploaded_at timestamptz,
  ADD COLUMN IF NOT EXISTS signoff_deadline_at timestamptz,
  ADD COLUMN IF NOT EXISTS receipt_status text NOT NULL DEFAULT 'unbooked'
    CHECK (receipt_status IN ('unbooked','pending_signoff','approved','transferred','disputed','expired_refunded')),
  ADD COLUMN IF NOT EXISTS stripe_transfer_id text,
  ADD COLUMN IF NOT EXISTS transferred_at timestamptz,
  ADD COLUMN IF NOT EXISTS transferred_cents bigint CHECK (transferred_cents IS NULL OR transferred_cents >= 0);

CREATE UNIQUE INDEX IF NOT EXISTS creative_trip_items_receipt_sha256_uniq
  ON public.creative_trip_items (receipt_sha256)
  WHERE receipt_sha256 IS NOT NULL;

-- 4. Extend creative_receipt_votes with optional dispute_reason & created_at
ALTER TABLE public.creative_receipt_votes
  ADD COLUMN IF NOT EXISTS dispute_reason text CHECK (dispute_reason IS NULL OR length(dispute_reason) <= 500),
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

-- 5. New table: creative_trip_pledges (SetupIntent -> off-session PaymentIntent -> Refund)
CREATE TABLE IF NOT EXISTS public.creative_trip_pledges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES public.creative_trips(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  base_share_cents bigint NOT NULL CHECK (base_share_cents BETWEEN 0 AND 100000000),
  organizer_margin_cents bigint NOT NULL DEFAULT 0 CHECK (organizer_margin_cents BETWEEN 0 AND 20000000),
  amount_cents bigint NOT NULL CHECK (amount_cents = base_share_cents + organizer_margin_cents AND amount_cents BETWEEN 100 AND 120000000),
  stripe_customer_id text,
  stripe_setup_intent_id text UNIQUE,
  stripe_payment_method_id text,
  stripe_payment_intent_id text UNIQUE,
  stripe_charge_id text,
  card_fingerprint text,
  card_brand text,
  card_last4 text,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN (
      'pending','card_saved','charging','paid','payment_failed',
      'forfeited','refunding','partially_refunded','refunded','disputed','cancelled'
    )),
  saved_at timestamptz,
  paid_at timestamptz,
  grace_deadline_at timestamptz,
  last_payment_error text,
  refunded_cents bigint NOT NULL DEFAULT 0 CHECK (refunded_cents >= 0 AND refunded_cents <= amount_cents),
  refunded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (trip_id, user_id)
);

CREATE INDEX IF NOT EXISTS creative_trip_pledges_trip_status_idx
  ON public.creative_trip_pledges (trip_id, status);

-- 6. New table: creative_trip_escrow_ledger (append-only audit of all Stripe money events)
CREATE TABLE IF NOT EXISTS public.creative_trip_escrow_ledger (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  trip_id uuid NOT NULL REFERENCES public.creative_trips(id) ON DELETE CASCADE,
  pledge_id uuid REFERENCES public.creative_trip_pledges(id) ON DELETE SET NULL,
  item_id uuid REFERENCES public.creative_trip_items(id) ON DELETE SET NULL,
  kind text NOT NULL CHECK (kind IN (
    'setup_saved','charge','charge_failed','transfer','margin_transfer',
    'refund','dispute_hold','dispute_release','forfeit'
  )),
  amount_cents bigint NOT NULL CHECK (amount_cents >= 0),
  stripe_object_id text,
  idempotency_key text NOT NULL UNIQUE,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS creative_trip_escrow_ledger_trip_idx
  ON public.creative_trip_escrow_ledger (trip_id, id DESC);

-- 7. New table: creative_trip_ratings (post-trip ratings by paid non-organizer travelers)
CREATE TABLE IF NOT EXISTS public.creative_trip_ratings (
  trip_id uuid NOT NULL REFERENCES public.creative_trips(id) ON DELETE CASCADE,
  rater_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  organizer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text NOT NULL DEFAULT '' CHECK (length(comment) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (trip_id, rater_id),
  CHECK (rater_id <> organizer_id)
);

-- 8. New table: creative_organizer_qualifications (3 completed trips, 3+ distinct paid travelers each, 4.5+ avg rating, 0 disputes, Connect KYC)
CREATE TABLE IF NOT EXISTS public.creative_organizer_qualifications (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  completed_trips_count integer NOT NULL DEFAULT 0,
  avg_rating numeric(3,2) NOT NULL DEFAULT 0.00,
  ratings_count integer NOT NULL DEFAULT 0,
  dispute_count integer NOT NULL DEFAULT 0,
  connect_verified boolean NOT NULL DEFAULT false,
  qualified_for_margin boolean NOT NULL DEFAULT false,
  qualified_at timestamptz,
  revoked_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 9. Strict RLS + REVOKE ALL on all new escrow tables (zero direct client writes/reads)
ALTER TABLE public.creative_trip_pledges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creative_trip_pledges FORCE ROW LEVEL SECURITY;
ALTER TABLE public.creative_trip_escrow_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creative_trip_escrow_ledger FORCE ROW LEVEL SECURITY;
ALTER TABLE public.creative_trip_ratings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creative_trip_ratings FORCE ROW LEVEL SECURITY;
ALTER TABLE public.creative_organizer_qualifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creative_organizer_qualifications FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.creative_trip_pledges,
  public.creative_trip_escrow_ledger,
  public.creative_trip_ratings,
  public.creative_organizer_qualifications
FROM PUBLIC, anon, authenticated;

-- 10. Helper: compute required pledge amount server-side
CREATE OR REPLACE FUNCTION public.creative_trip_required_pledge_cents(p_seat_price bigint, p_margin_bps integer)
RETURNS bigint LANGUAGE sql IMMUTABLE SET search_path='' AS $$
  SELECT coalesce(p_seat_price, 0) + round(coalesce(p_seat_price, 0)::numeric * coalesce(p_margin_bps, 0)::numeric / 10000.0)::bigint;
$$;

-- 11. Trigger: append-only ledger
CREATE OR REPLACE FUNCTION public.creative_trip_ledger_immutable()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  RAISE EXCEPTION 'Escrow ledger is append-only';
END $$;

DROP TRIGGER IF EXISTS creative_trip_ledger_immutable ON public.creative_trip_escrow_ledger;
CREATE TRIGGER creative_trip_ledger_immutable
  BEFORE UPDATE OR DELETE ON public.creative_trip_escrow_ledger
  FOR EACH ROW EXECUTE FUNCTION public.creative_trip_ledger_immutable();

-- 12. Trigger: enforce organizer 10-15% margin qualification in the DB
CREATE OR REPLACE FUNCTION public.enforce_organizer_margin_qualification()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF coalesce(NEW.organizer_margin_bps, 0) > 0 THEN
    IF NEW.organizer_margin_bps NOT BETWEEN 1000 AND 1500 THEN
      RAISE EXCEPTION 'Organizer margin must be 0 or between 10%% and 15%%';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.creative_organizer_qualifications q
      WHERE q.user_id = NEW.organizer_id
        AND q.qualified_for_margin = true
        AND q.revoked_at IS NULL
    ) THEN
      RAISE EXCEPTION 'Only verified organizers (3+ completed trips with 3+ paid travelers each, 4.5+ rating, 0 disputes, verified Connect) can charge a 10-15%% margin';
    END IF;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS enforce_organizer_margin_qualification ON public.creative_trips;
CREATE TRIGGER enforce_organizer_margin_qualification
  BEFORE INSERT OR UPDATE OF organizer_margin_bps ON public.creative_trips
  FOR EACH ROW EXECUTE FUNCTION public.enforce_organizer_margin_qualification();

-- 13. Trigger: enforce receipt immutability once uploaded
CREATE OR REPLACE FUNCTION public.enforce_receipt_immutability()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF OLD.receipt_sha256 IS NOT NULL THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'Uploaded receipts cannot be deleted';
    END IF;
    IF NEW.receipt_url IS DISTINCT FROM OLD.receipt_url
       OR NEW.receipt_sha256 IS DISTINCT FROM OLD.receipt_sha256
       OR NEW.actual_cents IS DISTINCT FROM OLD.actual_cents
       OR NEW.vendor_name IS DISTINCT FROM OLD.vendor_name
       OR NEW.booking_reference IS DISTINCT FROM OLD.booking_reference
       OR NEW.estimate_cents IS DISTINCT FROM OLD.estimate_cents
       OR NEW.booked_starts_on IS DISTINCT FROM OLD.booked_starts_on
       OR NEW.booked_ends_on IS DISTINCT FROM OLD.booked_ends_on THEN
      RAISE EXCEPTION 'Receipts cannot be edited after upload';
    END IF;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS enforce_receipt_immutability ON public.creative_trip_items;
CREATE TRIGGER enforce_receipt_immutability
  BEFORE UPDATE OR DELETE ON public.creative_trip_items
  FOR EACH ROW EXECUTE FUNCTION public.enforce_receipt_immutability();

-- 14. Trigger: enforce receipt voting anti-scam rules
CREATE OR REPLACE FUNCTION public.enforce_receipt_vote_rules()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  item public.creative_trip_items%ROWTYPE;
  t public.creative_trips%ROWTYPE;
BEGIN
  SELECT * INTO item FROM public.creative_trip_items WHERE id = NEW.item_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Receipt item not found'; END IF;
  SELECT * INTO t FROM public.creative_trips WHERE id = item.trip_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Trip not found'; END IF;

  IF t.escrow_enabled THEN
    IF item.receipt_sha256 IS NULL THEN
      RAISE EXCEPTION 'Cannot vote before a verified receipt is uploaded';
    END IF;
    IF NEW.user_id = t.organizer_id THEN
      RAISE EXCEPTION 'Organizers cannot vote on their own receipts';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.creative_trip_pledges p
      WHERE p.trip_id = t.id
        AND p.user_id = NEW.user_id
        AND p.status IN ('paid', 'partially_refunded')
    ) THEN
      RAISE EXCEPTION 'Only paid travelers can vote on receipts';
    END IF;
    IF item.receipt_status IN ('approved', 'transferred', 'expired_refunded') THEN
      RAISE EXCEPTION 'Voting is closed for this receipt';
    END IF;
    IF TG_OP = 'UPDATE' THEN
      RAISE EXCEPTION 'Each paid traveler gets one vote per receipt';
    END IF;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS enforce_receipt_vote_rules ON public.creative_receipt_votes;
CREATE TRIGGER enforce_receipt_vote_rules
  BEFORE INSERT OR UPDATE ON public.creative_receipt_votes
  FOR EACH ROW EXECUTE FUNCTION public.enforce_receipt_vote_rules();

-- 15. Update creative_trip_member_gate() to require saved card/paid pledge on escrow trips
CREATE OR REPLACE FUNCTION public.creative_trip_member_gate()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  t public.creative_trips%ROWTYPE;
  req_cents bigint;
BEGIN
  SELECT * INTO t FROM public.creative_trips WHERE id = NEW.trip_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Trip not found'; END IF;
  IF t.organizer_id = NEW.user_id THEN RETURN NEW; END IF;

  IF t.escrow_enabled AND coalesce(t.seat_price_cents, 0) > 0 THEN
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

-- 16. Update enforce_creative_trip_chat() to strictly gate group chat entry on pledge for escrow trips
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

  IF t.escrow_enabled AND coalesce(t.seat_price_cents, 0) > 0 AND NEW.user_id <> t.organizer_id THEN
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

-- 17. Update creative_trip_answer & creative_trip_invite_answer for escrow trips (approve/accept without bypassing pledge gate)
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

  IF t.escrow_enabled AND coalesce(t.seat_price_cents, 0) > 0 THEN
    -- Do NOT insert into creative_trip_members or conversation_participants yet; traveler must pledge + save card first.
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

  IF t.escrow_enabled AND coalesce(t.seat_price_cents, 0) > 0 THEN
    -- Traveler must pledge + save card before entering creative_trip_members / conversation_participants.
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
  VALUES (t.organizer_id, 'trip_invite_accepted', 'Invite accepted', coalesce(who, 'A creative') || ' joined ' || t.title || '.',
    jsonb_build_object('path', '/travel?trip=' || t.id, 'trip_id', t.id, 'user_id', me));
  RETURN public.creative_trip_snapshot(p_trip);
END $$;

-- 18. Organizer qualification refresh function
CREATE OR REPLACE FUNCTION public.refresh_organizer_qualification(p_user uuid, p_connect_verified boolean DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  v_trips int := 0;
  v_avg numeric(3,2) := 0.00;
  v_ratings int := 0;
  v_disputes int := 0;
  v_connect boolean := false;
  v_prev_connect boolean := false;
  v_revoked timestamptz := NULL;
  v_qualified boolean := false;
  v_prev_qual_at timestamptz := NULL;
  rec public.creative_organizer_qualifications%ROWTYPE;
BEGIN
  SELECT connect_verified, revoked_at, qualified_at
  INTO v_prev_connect, v_revoked, v_prev_qual_at
  FROM public.creative_organizer_qualifications WHERE user_id = p_user;

  IF p_connect_verified IS NOT NULL THEN
    v_connect := p_connect_verified;
  ELSE
    v_connect := coalesce(v_prev_connect, false);
  END IF;

  -- Count disputes across organizer's trips
  SELECT count(*)::int INTO v_disputes
  FROM public.creative_trips t
  WHERE t.organizer_id = p_user
    AND (
      t.escrow_status = 'disputed'
      OR EXISTS (SELECT 1 FROM public.creative_trip_pledges p WHERE p.trip_id = t.id AND p.status = 'disputed')
      OR EXISTS (SELECT 1 FROM public.creative_trip_items i WHERE i.trip_id = t.id AND i.receipt_status = 'disputed')
    );

  -- Count completed trips with >= 3 distinct paid non-organizer travelers (distinct card fingerprints) and 0 disputes
  WITH qualifying_trips AS (
    SELECT t.id
    FROM public.creative_trips t
    WHERE t.organizer_id = p_user
      AND t.status = 'completed'
      AND t.escrow_status <> 'disputed'
      AND NOT EXISTS (SELECT 1 FROM public.creative_trip_pledges p WHERE p.trip_id = t.id AND p.status = 'disputed')
      AND NOT EXISTS (SELECT 1 FROM public.creative_trip_items i WHERE i.trip_id = t.id AND i.receipt_status = 'disputed')
      AND (
        SELECT count(DISTINCT coalesce(p.card_fingerprint, p.user_id::text))
        FROM public.creative_trip_pledges p
        WHERE p.trip_id = t.id
          AND p.user_id <> t.organizer_id
          AND p.status IN ('paid', 'partially_refunded')
      ) >= 3
  )
  SELECT
    (SELECT count(*)::int FROM qualifying_trips),
    coalesce((SELECT round(avg(r.rating)::numeric, 2) FROM public.creative_trip_ratings r WHERE r.trip_id IN (SELECT id FROM qualifying_trips)), 0.00),
    (SELECT count(*)::int FROM public.creative_trip_ratings r WHERE r.trip_id IN (SELECT id FROM qualifying_trips))
  INTO v_trips, v_avg, v_ratings;

  IF v_disputes > 0 AND v_revoked IS NULL THEN
    v_revoked := now();
  END IF;

  v_qualified := (v_trips >= 3 AND v_avg >= 4.50 AND v_ratings >= 3 AND v_disputes = 0 AND v_connect = true AND v_revoked IS NULL);

  INSERT INTO public.creative_organizer_qualifications (
    user_id, completed_trips_count, avg_rating, ratings_count, dispute_count,
    connect_verified, qualified_for_margin, qualified_at, revoked_at, updated_at
  ) VALUES (
    p_user, v_trips, v_avg, v_ratings, v_disputes,
    v_connect, v_qualified,
    CASE WHEN v_qualified THEN coalesce(v_prev_qual_at, now()) ELSE NULL END,
    v_revoked, now()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    completed_trips_count = excluded.completed_trips_count,
    avg_rating = excluded.avg_rating,
    ratings_count = excluded.ratings_count,
    dispute_count = excluded.dispute_count,
    connect_verified = excluded.connect_verified,
    qualified_for_margin = excluded.qualified_for_margin,
    qualified_at = excluded.qualified_at,
    revoked_at = excluded.revoked_at,
    updated_at = now()
  RETURNING * INTO rec;

  RETURN to_jsonb(rec);
END $$;

-- 19. Post-trip rating RPC (only paid non-organizer travelers on completed trips)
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

  IF t.escrow_enabled THEN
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

-- 20. Organizer badge lookup RPC
CREATE OR REPLACE FUNCTION public.creative_trip_organizer_badge(p_user uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE
  target uuid := coalesce(p_user, auth.uid());
  rec public.creative_organizer_qualifications%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in first'; END IF;
  SELECT * INTO rec FROM public.creative_organizer_qualifications WHERE user_id = target;
  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'user_id', target,
      'completed_trips_count', 0,
      'avg_rating', 0,
      'ratings_count', 0,
      'dispute_count', 0,
      'connect_verified', false,
      'qualified_for_margin', false
    );
  END IF;
  RETURN to_jsonb(rec);
END $$;

-- 21. Pledge preview RPC (lets invited/approved/public travelers view escrow terms BEFORE entering chat)
CREATE OR REPLACE FUNCTION public.creative_trip_pledge_preview(p_trip uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE
  me uuid := auth.uid();
  t public.creative_trips%ROWTYPE;
  can_view boolean := false;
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
    'escrow_enabled', t.escrow_enabled,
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
      t.escrow_enabled AND coalesce(t.seat_price_cents, 0) > 0 AND t.organizer_id <> me
      AND t.escrow_status IN ('funding', 'draft')
      AND (
        EXISTS (SELECT 1 FROM public.creative_trip_invites WHERE trip_id = p_trip AND user_id = me AND status IN ('pending','accepted'))
        OR EXISTS (SELECT 1 FROM public.creative_trip_join_requests WHERE trip_id = p_trip AND user_id = me AND status = 'approved')
      )
    )
  );
END $$;

-- 22. Extend creative_trip_create to accept escrow settings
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

-- 23. Extend creative_trip_snapshot to include escrow pledges, ledger, organizer badge, ratings & vote counts
CREATE OR REPLACE FUNCTION public.creative_trip_snapshot(p_trip uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE t public.creative_trips%ROWTYPE; result jsonb;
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
    'total_cents', (SELECT total FROM totals),
    'members', (SELECT coalesce(jsonb_agg(to_jsonb(m) ORDER BY user_id), '[]'::jsonb) FROM members m),
    'items', (SELECT coalesce(jsonb_agg(to_jsonb(i) ORDER BY id), '[]'::jsonb) FROM items i),
    'pledges', (SELECT coalesce(jsonb_agg(to_jsonb(pl) ORDER BY user_id), '[]'::jsonb) FROM pledges pl),
    'ledger', (
      SELECT coalesce(jsonb_agg(to_jsonb(l) ORDER BY id DESC), '[]'::jsonb)
      FROM (
        SELECT id, kind, amount_cents, stripe_object_id, item_id, pledge_id, created_at
        FROM public.creative_trip_escrow_ledger WHERE trip_id = p_trip ORDER BY id DESC LIMIT 50
      ) l
    ),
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

-- 24. Extend creative_trip_list to expose escrow summary & organizer badge
CREATE OR REPLACE FUNCTION public.creative_trip_list(p_city text DEFAULT NULL, p_start date DEFAULT NULL, p_end date DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT coalesce(jsonb_agg(row_to_json(row) ORDER BY starts_on, created_at DESC), '[]'::jsonb) FROM (
    SELECT t.id, t.organizer_id, t.city_key, t.city_label, t.title, t.starts_on, t.ends_on, t.capacity, t.notes, t.status, t.conversation_id, t.created_at,
      t.visibility,
      t.escrow_enabled, t.escrow_status, t.seat_price_cents, t.min_travelers, t.payment_due_at, t.booking_deadline_at, t.organizer_margin_bps,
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

-- 25. Explicit function grants
REVOKE ALL ON FUNCTION
  public.creative_trip_required_pledge_cents(bigint, integer),
  public.creative_trip_ledger_immutable(),
  public.enforce_organizer_margin_qualification(),
  public.enforce_receipt_immutability(),
  public.enforce_receipt_vote_rules(),
  public.refresh_organizer_qualification(uuid, boolean)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.creative_trip_required_pledge_cents(bigint, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.refresh_organizer_qualification(uuid, boolean) TO service_role;

REVOKE ALL ON FUNCTION
  public.creative_trip_rate(uuid, integer, text),
  public.creative_trip_organizer_badge(uuid),
  public.creative_trip_pledge_preview(uuid),
  public.creative_trip_create(jsonb),
  public.creative_trip_snapshot(uuid),
  public.creative_trip_list(text, date, date),
  public.creative_trip_answer(uuid, uuid, boolean),
  public.creative_trip_invite_answer(uuid, boolean)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.creative_trip_rate(uuid, integer, text),
  public.creative_trip_organizer_badge(uuid),
  public.creative_trip_pledge_preview(uuid),
  public.creative_trip_create(jsonb),
  public.creative_trip_snapshot(uuid),
  public.creative_trip_list(text, date, date),
  public.creative_trip_answer(uuid, uuid, boolean),
  public.creative_trip_invite_answer(uuid, boolean)
TO authenticated, service_role;

COMMIT;
