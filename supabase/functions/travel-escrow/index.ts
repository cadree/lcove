import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function requiredPledgeCents(seatPriceCents: number, marginBps: number) {
  const margin = Math.round((seatPriceCents * (marginBps || 0)) / 10000);
  return { base: seatPriceCents, margin, total: seatPriceCents + margin };
}

function extForMime(mime: string): string | null {
  if (mime === "application/pdf") return "pdf";
  if (mime === "image/png") return "png";
  if (mime === "image/jpeg") return "jpg";
  if (mime === "image/webp") return "webp";
  return null;
}

function decodeBase64(b64: string): Uint8Array {
  const cleaned = b64.includes(",") ? b64.split(",").pop()! : b64;
  const bin = atob(cleaned.trim());
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const stripeKey = Deno.env.get("STRIPE_SECRET_KEY") ?? "";

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

  // Server-enforced kill switch: env override (if explicitly "false") OR DB app_feature_flags('travel_escrow_enabled').
  if (Deno.env.get("TRAVEL_ESCROW_ENABLED")?.toLowerCase() === "false") {
    return json({ error: "Travel escrow is currently disabled" }, 503);
  }
  const { data: escrowFeatureOn, error: flagErr } = await admin.rpc("is_travel_escrow_enabled");
  if (flagErr || escrowFeatureOn !== true) {
    return json({ error: "Travel escrow is currently disabled" }, 503);
  }

  if (!stripeKey) return json({ error: "Stripe is not configured on this server" }, 500);
  const stripe = new Stripe(stripeKey, { apiVersion: "2025-08-27.basil" });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json({ error: "Authentication required" }, 401);
    const token = authHeader.slice(7);
    const { data: userRes, error: userErr } = await admin.auth.getUser(token);
    if (userErr || !userRes.user) return json({ error: "Invalid session" }, 401);
    const user = userRes.user;

    const body = await req.json();
    const action = String(body?.action || "");

    // Helper: get or create Stripe customer for this user
    async function ensureCustomer(existingCustomerId: string | null): Promise<string> {
      if (existingCustomerId) return existingCustomerId;
      const { data: prior } = await admin
        .from("creative_trip_pledges")
        .select("stripe_customer_id")
        .eq("user_id", user.id)
        .not("stripe_customer_id", "is", null)
        .limit(1)
        .maybeSingle();
      if (prior?.stripe_customer_id) return prior.stripe_customer_id;
      const customer = await stripe.customers.create({
        email: user.email || undefined,
        metadata: { user_id: user.id, source: "ether_travel_escrow" },
      });
      return customer.id;
    }

    // Helper: verify traveler is allowed to pledge (invited or approved, or recovering failed payment)
    async function validatePledgeEligibility(tripId: string) {
      const { data: trip, error: tripErr } = await admin
        .from("creative_trips")
        .select("*")
        .eq("id", tripId)
        .single();
      if (tripErr || !trip) throw new Error("Trip not found");
      if (!trip.escrow_enabled || !trip.seat_price_cents) {
        throw new Error("This trip does not have escrow enabled");
      }
      if (trip.organizer_id === user.id) {
        throw new Error("The organizer does not pledge a traveler seat");
      }

      const { data: existingPledge } = await admin
        .from("creative_trip_pledges")
        .select("*")
        .eq("trip_id", tripId)
        .eq("user_id", user.id)
        .maybeSingle();

      const isRecovering = existingPledge?.status === "payment_failed";
      if (!isRecovering && !["funding", "draft"].includes(trip.escrow_status)) {
        throw new Error("This trip is no longer accepting new pledges");
      }

      if (!isRecovering) {
        const [{ data: invite }, { data: reqRow }] = await Promise.all([
          admin
            .from("creative_trip_invites")
            .select("status")
            .eq("trip_id", tripId)
            .eq("user_id", user.id)
            .in("status", ["pending", "accepted"])
            .maybeSingle(),
          admin
            .from("creative_trip_join_requests")
            .select("status")
            .eq("trip_id", tripId)
            .eq("user_id", user.id)
            .eq("status", "approved")
            .maybeSingle(),
        ]);
        if (!invite && !reqRow) {
          throw new Error("You need an invite or organizer approval before pledging");
        }
      }

      return { trip, existingPledge, isRecovering };
    }

    if (action === "create_setup_intent" || action === "create_setup_checkout") {
      const tripId = String(body.trip_id || "");
      if (!tripId) return json({ error: "trip_id is required" }, 400);

      const { trip, existingPledge, isRecovering } = await validatePledgeEligibility(tripId);
      const amounts = requiredPledgeCents(Number(trip.seat_price_cents), Number(trip.organizer_margin_bps || 0));
      const customerId = await ensureCustomer(existingPledge?.stripe_customer_id ?? null);

      const { data: pledgeRow, error: upsertErr } = await admin
        .from("creative_trip_pledges")
        .upsert(
          {
            trip_id: tripId,
            user_id: user.id,
            base_share_cents: amounts.base,
            organizer_margin_cents: amounts.margin,
            amount_cents: amounts.total,
            stripe_customer_id: customerId,
            status: isRecovering ? "payment_failed" : (existingPledge?.status === "card_saved" ? "card_saved" : "pending"),
            updated_at: new Date().toISOString(),
          },
          { onConflict: "trip_id,user_id" }
        )
        .select("*")
        .single();
      if (upsertErr || !pledgeRow) throw new Error(upsertErr?.message || "Could not initialize pledge");

      if (action === "create_setup_intent") {
        const si = await stripe.setupIntents.create({
          customer: customerId,
          usage: "off_session",
          payment_method_types: ["card"],
          metadata: { trip_id: tripId, user_id: user.id, pledge_id: pledgeRow.id },
        });
        await admin
          .from("creative_trip_pledges")
          .update({ stripe_setup_intent_id: si.id, updated_at: new Date().toISOString() })
          .eq("id", pledgeRow.id);

        return json({
          setup_intent_id: si.id,
          client_secret: si.client_secret,
          pledge_id: pledgeRow.id,
          base_share_cents: amounts.base,
          organizer_margin_cents: amounts.margin,
          amount_cents: amounts.total,
        });
      }

      const origin = String(body.return_url || req.headers.get("origin") || "https://etherbylcove.com").replace(/\/$/, "");
      const session = await stripe.checkout.sessions.create({
        mode: "setup",
        currency: "usd",
        customer: customerId,
        payment_method_types: ["card"],
        setup_intent_data: {
          metadata: { trip_id: tripId, user_id: user.id, pledge_id: pledgeRow.id },
        },
        success_url: `${origin}/travel?trip=${tripId}&escrow_session={CHECKOUT_SESSION_ID}`,
        cancel_url: `${origin}/travel?trip=${tripId}&escrow_cancelled=1`,
        metadata: { trip_id: tripId, user_id: user.id, pledge_id: pledgeRow.id },
      });

      return json({
        checkout_url: session.url,
        session_id: session.id,
        pledge_id: pledgeRow.id,
        base_share_cents: amounts.base,
        organizer_margin_cents: amounts.margin,
        amount_cents: amounts.total,
      });
    }

    if (action === "confirm_setup") {
      const tripId = String(body.trip_id || "");
      let setupIntentId = body.setup_intent_id ? String(body.setup_intent_id) : "";
      const sessionId = body.session_id ? String(body.session_id) : "";
      if (!tripId) return json({ error: "trip_id is required" }, 400);

      if (sessionId && !setupIntentId) {
        const sess = await stripe.checkout.sessions.retrieve(sessionId);
        if (sess.metadata?.user_id !== user.id || sess.metadata?.trip_id !== tripId) {
          return json({ error: "Session does not match this trip or user" }, 403);
        }
        setupIntentId = typeof sess.setup_intent === "string" ? sess.setup_intent : (sess.setup_intent?.id || "");
      }
      if (!setupIntentId) return json({ error: "setup_intent_id or session_id is required" }, 400);

      const si = await stripe.setupIntents.retrieve(setupIntentId);
      if (si.status !== "succeeded") {
        return json({ error: `Card setup not complete (status: ${si.status})` }, 400);
      }
      if (si.metadata?.trip_id !== tripId || si.metadata?.user_id !== user.id) {
        return json({ error: "SetupIntent does not belong to this traveler and trip" }, 403);
      }

      const pmId = typeof si.payment_method === "string" ? si.payment_method : si.payment_method?.id;
      if (!pmId) return json({ error: "No payment method attached to SetupIntent" }, 400);

      const pm = await stripe.paymentMethods.retrieve(pmId);
      const fingerprint = pm.card?.fingerprint || null;
      const brand = pm.card?.brand || null;
      const last4 = pm.card?.last4 || null;

      const { data: trip } = await admin.from("creative_trips").select("*").eq("id", tripId).single();
      if (!trip) return json({ error: "Trip not found" }, 404);

      const { data: existingPledge } = await admin
        .from("creative_trip_pledges")
        .select("*")
        .eq("trip_id", tripId)
        .eq("user_id", user.id)
        .single();
      if (!existingPledge) return json({ error: "Pledge record not found" }, 404);

      const nowIso = new Date().toISOString();

      // If recovering from a failed due-date charge within the 48h grace window, charge immediately
      if (existingPledge.status === "payment_failed") {
        const pi = await stripe.paymentIntents.create(
          {
            amount: Number(existingPledge.amount_cents),
            currency: "usd",
            customer: existingPledge.stripe_customer_id,
            payment_method: pmId,
            off_session: true,
            confirm: true,
            transfer_group: `trip_${tripId}`,
            metadata: { trip_id: tripId, user_id: user.id, pledge_id: existingPledge.id, recovery: "true" },
          },
          { idempotencyKey: `trip_recover_${existingPledge.id}_${pmId}` }
        );
        if (pi.status !== "succeeded") {
          return json({ error: `Recovery charge did not succeed (status: ${pi.status})` }, 402);
        }
        const chargeId = typeof pi.latest_charge === "string" ? pi.latest_charge : pi.latest_charge?.id || null;
        const { data: updated } = await admin
          .from("creative_trip_pledges")
          .update({
            stripe_setup_intent_id: si.id,
            stripe_payment_method_id: pmId,
            stripe_payment_intent_id: pi.id,
            stripe_charge_id: chargeId,
            card_fingerprint: fingerprint,
            card_brand: brand,
            card_last4: last4,
            status: "paid",
            paid_at: nowIso,
            grace_deadline_at: null,
            last_payment_error: null,
            updated_at: nowIso,
          })
          .eq("id", existingPledge.id)
          .select("*")
          .single();

        await admin.from("creative_trip_escrow_ledger").upsert(
          {
            trip_id: tripId,
            pledge_id: existingPledge.id,
            kind: "charge",
            amount_cents: Number(existingPledge.amount_cents),
            stripe_object_id: pi.id,
            idempotency_key: `ledger_recover_${pi.id}`,
            metadata: { recovery: true, card_last4: last4 },
          },
          { onConflict: "idempotency_key", ignoreDuplicates: true }
        );

        return json({ ok: true, status: "paid", pledge: updated, payment_intent_id: pi.id, chat_unlocked: true });
      }

      // Normal pledge: save card & unlock trip membership + group chat
      const { data: updated, error: updErr } = await admin
        .from("creative_trip_pledges")
        .update({
          stripe_setup_intent_id: si.id,
          stripe_payment_method_id: pmId,
          card_fingerprint: fingerprint,
          card_brand: brand,
          card_last4: last4,
          status: "card_saved",
          saved_at: nowIso,
          updated_at: nowIso,
        })
        .eq("id", existingPledge.id)
        .select("*")
        .single();
      if (updErr) throw new Error(updErr.message);

      await admin.from("creative_trip_escrow_ledger").upsert(
        {
          trip_id: tripId,
          pledge_id: existingPledge.id,
          kind: "setup_saved",
          amount_cents: Number(existingPledge.amount_cents),
          stripe_object_id: si.id,
          idempotency_key: `ledger_setup_${si.id}`,
          metadata: { card_brand: brand, card_last4: last4, fingerprint },
        },
        { onConflict: "idempotency_key", ignoreDuplicates: true }
      );

      // Mark pending invite as accepted if present
      await admin
        .from("creative_trip_invites")
        .update({ status: "accepted", updated_at: nowIso })
        .eq("trip_id", tripId)
        .eq("user_id", user.id)
        .eq("status", "pending");

      // Insert into creative_trip_members & conversation_participants (DB triggers verify card_saved pledge!)
      const { error: memErr } = await admin
        .from("creative_trip_members")
        .upsert(
          { trip_id: tripId, user_id: user.id, pledge_cents: Number(existingPledge.amount_cents) },
          { onConflict: "trip_id,user_id" }
        );
      if (memErr) throw new Error(memErr.message);

      const { error: chatErr } = await admin
        .from("conversation_participants")
        .upsert(
          { conversation_id: trip.conversation_id, user_id: user.id },
          { onConflict: "conversation_id,user_id" }
        );
      if (chatErr) throw new Error(chatErr.message);

      await admin.from("creative_trip_audit").insert({
        trip_id: tripId,
        actor_id: user.id,
        action: "pledge_card_saved",
        revision: trip.revision,
        details: { amount_cents: existingPledge.amount_cents, card_last4: last4 },
      });

      return json({ ok: true, status: "card_saved", pledge: updated, chat_unlocked: true });
    }

    if (action === "upload_receipt") {
      const tripId = String(body.trip_id || "");
      const itemId = String(body.item_id || "");
      const fileBase64 = String(body.file_base64 || "");
      const contentType = String(body.content_type || "");
      const vendorName = String(body.vendor_name || "").trim();
      const bookingRef = String(body.booking_reference || "").trim();
      const actualCents = Number(body.actual_cents);
      const bookedStartsOn = String(body.booked_starts_on || "");
      const bookedEndsOn = String(body.booked_ends_on || "");
      const isRefundable = Boolean(body.is_refundable);

      const ext = extForMime(contentType);
      if (!ext) return json({ error: "Allowed receipt formats: PDF, PNG, JPEG, WebP" }, 400);
      if (!vendorName || !bookingRef) return json({ error: "Vendor name and booking reference are required" }, 400);
      if (!Number.isSafeInteger(actualCents) || actualCents <= 0) return json({ error: "Invalid actual_cents" }, 400);
      if (!fileBase64) return json({ error: "Receipt file is required" }, 400);

      const { data: trip } = await admin.from("creative_trips").select("*").eq("id", tripId).single();
      if (!trip) return json({ error: "Trip not found" }, 404);
      if (trip.organizer_id !== user.id) return json({ error: "Only the organizer can upload receipts" }, 403);
      if (!trip.escrow_enabled) return json({ error: "Trip does not have escrow enabled" }, 400);
      if (!["booking_window", "signoff_window"].includes(trip.escrow_status)) {
        return json({ error: `Receipts can only be uploaded during the 48h booking window (current: ${trip.escrow_status})` }, 400);
      }

      const { data: item } = await admin
        .from("creative_trip_items")
        .select("*")
        .eq("id", itemId)
        .eq("trip_id", tripId)
        .single();
      if (!item) return json({ error: "Budget item not found" }, 404);
      if (item.receipt_sha256) return json({ error: "Receipt already uploaded and locked" }, 409);
      if (actualCents > Number(item.estimate_cents)) {
        return json({ error: "Actual cost cannot exceed the approved estimate" }, 400);
      }
      if (bookedStartsOn && bookedEndsOn) {
        if (bookedEndsOn < trip.starts_on || bookedStartsOn > trip.ends_on) {
          return json({ error: "Booked dates must overlap the trip dates" }, 400);
        }
      }

      const bytes = decodeBase64(fileBase64);
      if (bytes.byteLength === 0 || bytes.byteLength > 10 * 1024 * 1024) {
        return json({ error: "Receipt file must be between 1 byte and 10 MB" }, 400);
      }
      const sha = await sha256Hex(bytes);

      const { data: dup } = await admin
        .from("creative_trip_items")
        .select("id")
        .eq("receipt_sha256", sha)
        .maybeSingle();
      if (dup) {
        return json({ error: "Duplicate receipt detected (SHA-256 already used on another item or trip)" }, 409);
      }

      const storagePath = `${tripId}/${itemId}/${sha}.${ext}`;
      const { error: uploadErr } = await admin.storage
        .from("trip-receipts")
        .upload(storagePath, bytes, { contentType, upsert: false });
      if (uploadErr) return json({ error: `Storage upload failed: ${uploadErr.message}` }, 500);

      const now = new Date();
      const signoffDeadline = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();

      const { error: updErr } = await admin
        .from("creative_trip_items")
        .update({
          receipt_url: storagePath,
          receipt_sha256: sha,
          actual_cents: actualCents,
          vendor_name: vendorName.slice(0, 120),
          booking_reference: bookingRef.slice(0, 120),
          booked_starts_on: bookedStartsOn || trip.starts_on,
          booked_ends_on: bookedEndsOn || trip.ends_on,
          is_refundable: isRefundable,
          purchased_by: user.id,
          receipt_uploaded_at: now.toISOString(),
          signoff_deadline_at: signoffDeadline,
          receipt_status: "pending_signoff",
        })
        .eq("id", itemId);
      if (updErr) return json({ error: updErr.message }, 400);

      await admin.from("creative_trip_audit").insert({
        trip_id: tripId,
        actor_id: user.id,
        action: "receipt_uploaded",
        revision: trip.revision,
        details: { item_id: itemId, actual_cents: actualCents, sha256: sha.slice(0, 12), vendor_name: vendorName },
      });

      return json({
        ok: true,
        item_id: itemId,
        receipt_sha256: sha,
        storage_path: storagePath,
        signoff_deadline_at: signoffDeadline,
      });
    }

    if (action === "get_receipt_url") {
      const tripId = String(body.trip_id || "");
      const itemId = String(body.item_id || "");
      const { data: member } = await admin
        .from("creative_trip_members")
        .select("user_id")
        .eq("trip_id", tripId)
        .eq("user_id", user.id)
        .maybeSingle();
      if (!member) return json({ error: "Only trip members can view receipts" }, 403);

      const { data: item } = await admin
        .from("creative_trip_items")
        .select("receipt_url")
        .eq("id", itemId)
        .eq("trip_id", tripId)
        .single();
      if (!item?.receipt_url) return json({ error: "No receipt uploaded" }, 404);
      if (item.receipt_url.startsWith("https://")) return json({ signed_url: item.receipt_url });

      const { data: signed, error: signErr } = await admin.storage
        .from("trip-receipts")
        .createSignedUrl(item.receipt_url, 300);
      if (signErr || !signed) return json({ error: signErr?.message || "Could not sign receipt URL" }, 500);
      return json({ signed_url: signed.signedUrl });
    }

    if (action === "vote_receipt") {
      const tripId = String(body.trip_id || "");
      const itemId = String(body.item_id || "");
      const approved = Boolean(body.approved);
      const disputeReason = body.dispute_reason ? String(body.dispute_reason).trim().slice(0, 500) : null;

      const { data: trip } = await admin.from("creative_trips").select("*").eq("id", tripId).single();
      if (!trip) return json({ error: "Trip not found" }, 404);
      const { data: item } = await admin
        .from("creative_trip_items")
        .select("*")
        .eq("id", itemId)
        .eq("trip_id", tripId)
        .single();
      if (!item) return json({ error: "Item not found" }, 404);

      if (item.signoff_deadline_at && new Date(item.signoff_deadline_at).getTime() < Date.now()) {
        return json({ error: "The 24-hour sign-off window for this receipt has closed" }, 400);
      }

      // Insert vote — DB trigger enforces: paid non-organizer only, 1 vote per member, no organizer self-vote
      const { error: voteErr } = await admin.from("creative_receipt_votes").insert({
        item_id: itemId,
        user_id: user.id,
        approved,
        dispute_reason: approved ? null : disputeReason,
      });
      if (voteErr) return json({ error: voteErr.message }, 400);

      // Compute distinct-fingerprint vote tallies among paid non-organizer travelers
      const { data: paidPledges } = await admin
        .from("creative_trip_pledges")
        .select("user_id, card_fingerprint, base_share_cents, organizer_margin_cents, amount_cents, refunded_cents")
        .eq("trip_id", tripId)
        .neq("user_id", trip.organizer_id)
        .in("status", ["paid", "partially_refunded"]);

      const { data: votes } = await admin
        .from("creative_receipt_votes")
        .select("user_id, approved")
        .eq("item_id", itemId);

      const fpByUser = new Map<string, string>();
      const eligibleFps = new Set<string>();
      for (const p of paidPledges || []) {
        const fp = p.card_fingerprint || p.user_id;
        fpByUser.set(p.user_id, fp);
        eligibleFps.add(fp);
      }
      const approveFps = new Set<string>();
      const rejectFps = new Set<string>();
      for (const v of votes || []) {
        const fp = fpByUser.get(v.user_id);
        if (!fp) continue;
        if (v.approved) approveFps.add(fp);
        else rejectFps.add(fp);
      }

      const eligibleCount = eligibleFps.size;
      const approveCount = approveFps.size;
      const rejectCount = rejectFps.size;

      // >= 34% reject -> disputed (freezes transfer)
      if (eligibleCount > 0 && rejectCount * 3 > eligibleCount) {
        await admin.from("creative_trip_items").update({ receipt_status: "disputed" }).eq("id", itemId);
        await admin.from("creative_trips").update({ escrow_status: "disputed" }).eq("id", tripId);
        await admin.from("creative_trip_escrow_ledger").upsert(
          {
            trip_id: tripId,
            item_id: itemId,
            kind: "dispute_hold",
            amount_cents: Number(item.actual_cents || 0),
            idempotency_key: `ledger_dispute_${itemId}`,
            metadata: { reject_count: rejectCount, eligible_count: eligibleCount, reason: disputeReason },
          },
          { onConflict: "idempotency_key", ignoreDuplicates: true }
        );
        await admin.rpc("refresh_organizer_qualification", { p_user: trip.organizer_id });
        return json({ ok: true, receipt_status: "disputed", approve_count: approveCount, reject_count: rejectCount, eligible_count: eligibleCount });
      }

      // >= 2/3 supermajority approve -> mark approved & transfer item.actual_cents to organizer's Connect account
      if (eligibleCount > 0 && approveCount * 3 >= eligibleCount * 2 && rejectCount === 0) {
        await admin.from("creative_trip_items").update({ receipt_status: "approved" }).eq("id", itemId);

        const { data: orgProfile } = await admin
          .from("profiles")
          .select("stripe_connect_account_id")
          .eq("user_id", trip.organizer_id)
          .single();
        const destConnectId = orgProfile?.stripe_connect_account_id;
        if (!destConnectId) {
          return json({
            ok: true,
            receipt_status: "approved",
            warning: "Organizer has no Stripe Connect account linked yet; transfer pending",
            approve_count: approveCount,
            eligible_count: eligibleCount,
          });
        }

        // Compute remaining held base funds on this trip
        const totalBasePaid = (paidPledges || []).reduce((s, p) => s + Number(p.base_share_cents) - Number(p.refunded_cents || 0), 0);
        const { data: priorTransfers } = await admin
          .from("creative_trip_escrow_ledger")
          .select("amount_cents")
          .eq("trip_id", tripId)
          .eq("kind", "transfer");
        const alreadyTransferred = (priorTransfers || []).reduce((s, r) => s + Number(r.amount_cents), 0);
        const remaining = Math.max(0, totalBasePaid - alreadyTransferred);
        const transferCents = Math.min(Number(item.actual_cents), remaining);

        if (transferCents <= 0) {
          return json({ error: "No remaining held funds available to transfer for this receipt" }, 400);
        }

        const transfer = await stripe.transfers.create(
          {
            amount: transferCents,
            currency: "usd",
            destination: destConnectId,
            transfer_group: `trip_${tripId}`,
            metadata: { trip_id: tripId, item_id: itemId, vendor_name: item.vendor_name || "" },
          },
          { idempotencyKey: `trip_transfer_${itemId}` }
        );

        const nowIso = new Date().toISOString();
        await admin
          .from("creative_trip_items")
          .update({
            receipt_status: "transferred",
            stripe_transfer_id: transfer.id,
            transferred_at: nowIso,
            transferred_cents: transferCents,
          })
          .eq("id", itemId);

        await admin.from("creative_trip_escrow_ledger").upsert(
          {
            trip_id: tripId,
            item_id: itemId,
            kind: "transfer",
            amount_cents: transferCents,
            stripe_object_id: transfer.id,
            idempotency_key: `ledger_transfer_${itemId}`,
            metadata: { destination: destConnectId, approve_count: approveCount, eligible_count: eligibleCount },
          },
          { onConflict: "idempotency_key", ignoreDuplicates: true }
        );

        // If all items on the trip are now transferred, mark trip booked (and transfer organizer margin if any)
        const { data: allItems } = await admin
          .from("creative_trip_items")
          .select("id, receipt_status")
          .eq("trip_id", tripId);
        const allTransferred = (allItems || []).length > 0 && (allItems || []).every((i) => i.receipt_status === "transferred");
        let marginTransferId: string | null = null;
        if (allTransferred) {
          const totalMargin = (paidPledges || []).reduce((s, p) => s + Number(p.organizer_margin_cents || 0), 0);
          if (totalMargin > 0) {
            const mt = await stripe.transfers.create(
              {
                amount: totalMargin,
                currency: "usd",
                destination: destConnectId,
                transfer_group: `trip_${tripId}`,
                metadata: { trip_id: tripId, kind: "organizer_margin" },
              },
              { idempotencyKey: `trip_margin_${tripId}` }
            );
            marginTransferId = mt.id;
            await admin.from("creative_trip_escrow_ledger").upsert(
              {
                trip_id: tripId,
                kind: "margin_transfer",
                amount_cents: totalMargin,
                stripe_object_id: mt.id,
                idempotency_key: `ledger_margin_${tripId}`,
                metadata: { destination: destConnectId, margin_bps: trip.organizer_margin_bps },
              },
              { onConflict: "idempotency_key", ignoreDuplicates: true }
            );
          }
          await admin.from("creative_trips").update({ status: "booked", escrow_status: "booked" }).eq("id", tripId);
        }

        return json({
          ok: true,
          receipt_status: "transferred",
          stripe_transfer_id: transfer.id,
          transferred_cents: transferCents,
          margin_transfer_id: marginTransferId,
          trip_booked: allTransferred,
          approve_count: approveCount,
          eligible_count: eligibleCount,
        });
      }

      return json({
        ok: true,
        receipt_status: "pending_signoff",
        approve_count: approveCount,
        reject_count: rejectCount,
        eligible_count: eligibleCount,
      });
    }

    if (action === "setup_organizer_connect") {
      const { data: profile } = await admin
        .from("profiles")
        .select("stripe_connect_account_id")
        .eq("user_id", user.id)
        .single();
      let accountId = profile?.stripe_connect_account_id || null;
      if (!accountId) {
        const acct = await stripe.accounts.create({
          type: "express",
          email: user.email || undefined,
          capabilities: { transfers: { requested: true }, card_payments: { requested: true } },
          metadata: { user_id: user.id, source: "ether_travel_organizer" },
        });
        accountId = acct.id;
        await admin.from("profiles").update({ stripe_connect_account_id: accountId }).eq("user_id", user.id);
      }
      const acct = await stripe.accounts.retrieve(accountId);
      const verified = Boolean(acct.charges_enabled && acct.payouts_enabled);
      await admin.rpc("refresh_organizer_qualification", { p_user: user.id, p_connect_verified: verified });

      let onboardingUrl: string | null = null;
      if (!verified) {
        const origin = String(body.return_url || req.headers.get("origin") || "https://etherbylcove.com").replace(/\/$/, "");
        const link = await stripe.accountLinks.create({
          account: accountId,
          refresh_url: `${origin}/travel`,
          return_url: `${origin}/travel`,
          type: "account_onboarding",
        });
        onboardingUrl = link.url;
      }
      return json({ ok: true, account_id: accountId, connect_verified: verified, onboarding_url: onboardingUrl });
    }

    return json({ error: `Unknown action: ${action}` }, 400);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return json({ error: message }, 400);
  }
});
