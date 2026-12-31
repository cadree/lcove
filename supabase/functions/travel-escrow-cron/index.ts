import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-internal-secret",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function distributeProRata(totalRefund: number, pledges: { id: string; available: number }[]): Map<string, number> {
  const out = new Map<string, number>();
  const sumAvail = pledges.reduce((s, p) => s + p.available, 0);
  if (totalRefund <= 0 || sumAvail <= 0) return out;
  const target = Math.min(totalRefund, sumAvail);
  let assigned = 0;
  const sorted = [...pledges].sort((a, b) => a.id.localeCompare(b.id));
  const remainders: { id: string; rem: number; cap: number }[] = [];

  for (const p of sorted) {
    const exact = (target * p.available) / sumAvail;
    const base = Math.min(p.available, Math.floor(exact));
    out.set(p.id, base);
    assigned += base;
    remainders.push({ id: p.id, rem: exact - base, cap: p.available - base });
  }
  remainders.sort((a, b) => b.rem - a.rem || a.id.localeCompare(b.id));
  let leftover = target - assigned;
  for (const r of remainders) {
    if (leftover <= 0) break;
    if (r.cap > 0) {
      out.set(r.id, (out.get(r.id) || 0) + 1);
      leftover--;
    }
  }
  return out;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const internalSecret = Deno.env.get("INTERNAL_FUNCTION_SECRET") ?? "";
  const stripeKey = Deno.env.get("STRIPE_SECRET_KEY") ?? "";

  const reqSecret = req.headers.get("x-internal-secret") || "";
  const authHeader = req.headers.get("Authorization") || "";
  const isAuthorized =
    (internalSecret && reqSecret === internalSecret) ||
    (serviceKey && authHeader === `Bearer ${serviceKey}`);
  if (!isAuthorized) return json({ error: "Unauthorized" }, 401);

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

  // Server-enforced kill switch: no-op when travel escrow is disabled.
  if (Deno.env.get("TRAVEL_ESCROW_ENABLED")?.toLowerCase() === "false") {
    return json({ skipped: true, reason: "travel_escrow_disabled" }, 200);
  }
  const { data: escrowFeatureOn, error: flagErr } = await admin.rpc("is_travel_escrow_enabled");
  if (flagErr || escrowFeatureOn !== true) {
    return json({ skipped: true, reason: "travel_escrow_disabled" }, 200);
  }

  if (!stripeKey) return json({ error: "Stripe not configured" }, 500);
  const stripe = new Stripe(stripeKey, { apiVersion: "2025-08-27.basil" });

  let scopedTripId: string | null = null;
  try {
    const body = await req.json();
    if (body?.trip_id) scopedTripId = String(body.trip_id);
  } catch {
    // Empty body is valid for cron invocations
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const summary: Record<string, unknown> = {
    charged_trips: [],
    forfeited_pledges: [],
    refunded_trips: [],
    cancelled_unfunded: [],
  };

  try {
    // 1. DUE-DATE CHARGING: funding trips where payment_due_at <= now()
    let dueQuery = admin
      .from("creative_trips")
      .select("*")
      .eq("escrow_enabled", true)
      .eq("escrow_status", "funding")
      .lte("payment_due_at", nowIso);
    if (scopedTripId) dueQuery = dueQuery.eq("id", scopedTripId);
    const { data: dueTrips } = await dueQuery;

    for (const trip of dueTrips || []) {
      const { data: pledges } = await admin
        .from("creative_trip_pledges")
        .select("*")
        .eq("trip_id", trip.id)
        .in("status", ["card_saved", "paid"]);

      const distinctFps = new Set((pledges || []).map((p) => p.card_fingerprint || p.user_id));
      // Organizer + distinct saved-card travelers must meet min_travelers
      const totalTravelers = distinctFps.size + 1;
      if (totalTravelers < Number(trip.min_travelers || 2)) {
        await admin
          .from("creative_trips")
          .update({ escrow_status: "cancelled_unfunded", status: "cancelled" })
          .eq("id", trip.id);
        await admin
          .from("creative_trip_pledges")
          .update({ status: "cancelled", updated_at: nowIso })
          .eq("trip_id", trip.id)
          .in("status", ["pending", "card_saved"]);
        (summary.cancelled_unfunded as unknown[]).push(trip.id);
        continue;
      }

      const bookingDeadline = new Date(now.getTime() + 48 * 60 * 60 * 1000).toISOString();
      await admin
        .from("creative_trips")
        .update({ escrow_status: "booking_window", booking_deadline_at: bookingDeadline })
        .eq("id", trip.id);

      const tripCharges: unknown[] = [];
      for (const p of pledges || []) {
        if (p.status !== "card_saved") continue;
        try {
          const pi = await stripe.paymentIntents.create(
            {
              amount: Number(p.amount_cents),
              currency: "usd",
              customer: p.stripe_customer_id,
              payment_method: p.stripe_payment_method_id,
              off_session: true,
              confirm: true,
              transfer_group: `trip_${trip.id}`,
              metadata: { trip_id: trip.id, user_id: p.user_id, pledge_id: p.id },
            },
            { idempotencyKey: `trip_charge_${p.id}` }
          );
          if (pi.status === "succeeded") {
            const chargeId = typeof pi.latest_charge === "string" ? pi.latest_charge : pi.latest_charge?.id || null;
            await admin
              .from("creative_trip_pledges")
              .update({
                status: "paid",
                stripe_payment_intent_id: pi.id,
                stripe_charge_id: chargeId,
                paid_at: nowIso,
                last_payment_error: null,
                updated_at: nowIso,
              })
              .eq("id", p.id);
            await admin.from("creative_trip_escrow_ledger").upsert(
              {
                trip_id: trip.id,
                pledge_id: p.id,
                kind: "charge",
                amount_cents: Number(p.amount_cents),
                stripe_object_id: pi.id,
                idempotency_key: `ledger_charge_${p.id}`,
                metadata: { charge_id: chargeId },
              },
              { onConflict: "idempotency_key", ignoreDuplicates: true }
            );
            tripCharges.push({ pledge_id: p.id, status: "paid", payment_intent_id: pi.id });
          } else {
            throw new Error(`PaymentIntent status: ${pi.status}`);
          }
        } catch (err) {
          const errMsg = err instanceof Error ? err.message : String(err);
          const graceDeadline = new Date(now.getTime() + 48 * 60 * 60 * 1000).toISOString();
          await admin
            .from("creative_trip_pledges")
            .update({
              status: "payment_failed",
              grace_deadline_at: graceDeadline,
              last_payment_error: errMsg.slice(0, 300),
              updated_at: nowIso,
            })
            .eq("id", p.id);
          await admin.from("creative_trip_escrow_ledger").upsert(
            {
              trip_id: trip.id,
              pledge_id: p.id,
              kind: "charge_failed",
              amount_cents: Number(p.amount_cents),
              idempotency_key: `ledger_charge_fail_${p.id}`,
              metadata: { error: errMsg.slice(0, 200), grace_deadline_at: graceDeadline },
            },
            { onConflict: "idempotency_key", ignoreDuplicates: true }
          );
          tripCharges.push({ pledge_id: p.id, status: "payment_failed", grace_deadline_at: graceDeadline, error: errMsg });
        }
      }
      (summary.charged_trips as unknown[]).push({ trip_id: trip.id, booking_deadline_at: bookingDeadline, charges: tripCharges });
    }

    // 2. FAILED-CHARGE 48h GRACE EXPIRATION -> FORFEIT SPOT
    let graceQuery = admin
      .from("creative_trip_pledges")
      .select("*, creative_trips!inner(id, conversation_id, revision)")
      .eq("status", "payment_failed")
      .lte("grace_deadline_at", nowIso);
    if (scopedTripId) graceQuery = graceQuery.eq("trip_id", scopedTripId);
    const { data: expiredGrace } = await graceQuery;

    for (const row of expiredGrace || []) {
      const tripInfo = row.creative_trips as { id: string; conversation_id: string; revision: number };
      await admin
        .from("creative_trip_pledges")
        .update({ status: "forfeited", updated_at: nowIso })
        .eq("id", row.id);
      await admin
        .from("creative_trip_members")
        .delete()
        .eq("trip_id", row.trip_id)
        .eq("user_id", row.user_id);
      await admin
        .from("conversation_participants")
        .delete()
        .eq("conversation_id", tripInfo.conversation_id)
        .eq("user_id", row.user_id);
      await admin.from("creative_trip_escrow_ledger").upsert(
        {
          trip_id: row.trip_id,
          pledge_id: row.id,
          kind: "forfeit",
          amount_cents: Number(row.amount_cents),
          idempotency_key: `ledger_forfeit_${row.id}`,
          metadata: { reason: "48h_payment_grace_expired" },
        },
        { onConflict: "idempotency_key", ignoreDuplicates: true }
      );
      await admin.from("creative_trip_audit").insert({
        trip_id: row.trip_id,
        actor_id: row.user_id,
        action: "pledge_forfeited",
        revision: tripInfo.revision,
        details: { pledge_id: row.id },
      });
      (summary.forfeited_pledges as unknown[]).push({ trip_id: row.trip_id, pledge_id: row.id, user_id: row.user_id });
    }

    // 3. 48h BOOKING DEADLINE / UNAPPROVED RECEIPTS -> AUTO-REFUND PRO RATA
    let expQuery = admin
      .from("creative_trips")
      .select("*")
      .eq("escrow_enabled", true)
      .in("escrow_status", ["booking_window", "signoff_window"])
      .lte("booking_deadline_at", nowIso);
    if (scopedTripId) expQuery = expQuery.eq("id", scopedTripId);
    const { data: expiredTrips } = await expQuery;

    for (const trip of expiredTrips || []) {
      const { data: items } = await admin
        .from("creative_trip_items")
        .select("*")
        .eq("trip_id", trip.id);

      // Mark any unapproved / unbooked items as expired_refunded
      for (const item of items || []) {
        if (["unbooked", "pending_signoff"].includes(item.receipt_status)) {
          await admin
            .from("creative_trip_items")
            .update({ receipt_status: "expired_refunded" })
            .eq("id", item.id);
        }
      }

      const { data: paidPledges } = await admin
        .from("creative_trip_pledges")
        .select("*")
        .eq("trip_id", trip.id)
        .in("status", ["paid", "partially_refunded"]);

      const { data: transfers } = await admin
        .from("creative_trip_escrow_ledger")
        .select("amount_cents")
        .eq("trip_id", trip.id)
        .in("kind", ["transfer", "margin_transfer"]);

      const totalTransferred = (transfers || []).reduce((s, t) => s + Number(t.amount_cents), 0);
      const totalPaidNet = (paidPledges || []).reduce((s, p) => s + (Number(p.amount_cents) - Number(p.refunded_cents || 0)), 0);
      const toRefundTotal = Math.max(0, totalPaidNet - totalTransferred);

      const refundResults: unknown[] = [];
      if (toRefundTotal > 0 && (paidPledges || []).length > 0) {
        const shares = distributeProRata(
          toRefundTotal,
          (paidPledges || []).map((p) => ({
            id: p.id,
            available: Number(p.amount_cents) - Number(p.refunded_cents || 0),
          }))
        );

        for (const p of paidPledges || []) {
          const share = shares.get(p.id) || 0;
          if (share <= 0 || !p.stripe_payment_intent_id) continue;
          const refund = await stripe.refunds.create(
            {
              payment_intent: p.stripe_payment_intent_id,
              amount: share,
              metadata: { trip_id: trip.id, pledge_id: p.id, reason: "booking_window_48h_auto_refund" },
            },
            { idempotencyKey: `trip_autorefund_${p.id}_${share}` }
          );
          const newRefunded = Number(p.refunded_cents || 0) + share;
          const newStatus = newRefunded >= Number(p.amount_cents) ? "refunded" : "partially_refunded";
          await admin
            .from("creative_trip_pledges")
            .update({
              refunded_cents: newRefunded,
              refunded_at: nowIso,
              status: newStatus,
              updated_at: nowIso,
            })
            .eq("id", p.id);
          await admin.from("creative_trip_escrow_ledger").upsert(
            {
              trip_id: trip.id,
              pledge_id: p.id,
              kind: "refund",
              amount_cents: share,
              stripe_object_id: refund.id,
              idempotency_key: `ledger_refund_${refund.id}`,
              metadata: { reason: "48h_unapproved_auto_refund" },
            },
            { onConflict: "idempotency_key", ignoreDuplicates: true }
          );
          refundResults.push({ pledge_id: p.id, refund_id: refund.id, amount_cents: share, status: newStatus });
        }
      }

      const finalEscrowStatus = totalTransferred === 0 ? "refunded" : "booked";
      const finalTripStatus = totalTransferred === 0 ? "cancelled" : "booked";
      await admin
        .from("creative_trips")
        .update({ escrow_status: finalEscrowStatus, status: finalTripStatus })
        .eq("id", trip.id);

      (summary.refunded_trips as unknown[]).push({
        trip_id: trip.id,
        total_refunded_cents: toRefundTotal,
        total_transferred_cents: totalTransferred,
        refunds: refundResults,
      });
    }

    return json({ ok: true, processed_at: nowIso, ...summary });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return json({ error: message }, 500);
  }
});
