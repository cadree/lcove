import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import Stripe from "stripe";
import { handleResendWebhook } from "../supabase/functions/_shared/resend-webhook.mjs";
import { createSupabaseStripeDb, handleSignedStripeWebhook } from "../supabase/functions/_shared/stripe-webhook-dispatch.mjs";

const resendSecret = "whsec_" + Buffer.from("local-resend-fixture").toString("base64");
const stripeSecret = "whsec_local_stripe_fixture";
const stripe = new Stripe("sk_test_local_fixture", { apiVersion: "2025-08-27.basil" });

function emailRequest(payload, { secret = resendSecret, age = 0, id = "msg_fixture" } = {}) {
  const body = JSON.stringify(payload);
  const timestamp = String(Math.floor(Date.now() / 1000) - age);
  const signature = createHmac("sha256", Buffer.from(secret.slice(6), "base64"))
    .update(id + "." + timestamp + "." + body).digest("base64");
  return new Request("https://example.com/resend-webhook", {
    method: "POST",
    headers: { "svix-id": id, "svix-timestamp": timestamp, "svix-signature": "v1," + signature },
    body,
  });
}

function email(type, extra = {}) {
  return {
    type,
    data: {
      email_id: "email_fixture",
      from: "ETHER <notifications@etherbylcove.com>",
      to: ["Artist@Example.com"],
      ...extra,
    },
  };
}

function emailDb(failOn) {
  const calls = [];
  return {
    calls,
    admin: () => ({
      rpc: async (name, args) => {
        calls.push({ name, args });
        return name === failOn ? { data: null, error: { code: "XX000", message: "failed" } } : { data: { ok: true }, error: null };
      },
    }),
  };
}

test("Resend permanent bounces and complaints suppress recipients", async () => {
  for (const payload of [
    email("email.bounced", { bounce: { type: "Permanent" } }),
    email("email.complained"),
  ]) {
    const db = emailDb();
    const res = await handleResendWebhook(emailRequest(payload), { secret: resendSecret, admin: db.admin });
    assert.equal(res.status, 200);
    assert.deepEqual(db.calls[0], {
      name: "record_resend_suppression",
      args: {
        p_event_id: "msg_fixture",
        p_event_type: payload.type,
        p_email_id: "email_fixture",
        p_recipients: ["artist@example.com"],
      },
    });
    assert.equal(db.calls[1].name, "record_notification_engagement");
  }
});

test("Resend does not suppress transient bounces, deliveries, or other senders", async () => {
  for (const payload of [
    email("email.bounced", { bounce: { type: "Transient" } }),
    email("email.bounced", { bounce: { type: "Undetermined" } }),
    email("email.delivered"),
    email("email.complained", { from: "Other <mail@example.org>" }),
    email("email.complained", { from: "Fake <mail@etherbylcove.com.example.org>" }),
  ]) {
    const db = emailDb();
    const res = await handleResendWebhook(emailRequest(payload), { secret: resendSecret, admin: db.admin });
    assert.equal(res.status, 200);
    assert.deepEqual(db.calls.map((c) => c.name), ["record_notification_engagement"]);
  }
});

test("Resend rejects invalid, expired, and unconfigured webhooks", async () => {
  const payload = email("email.complained");
  const wrong = "whsec_" + Buffer.from("wrong-fixture").toString("base64");
  for (const [request, secret, status] of [
    [emailRequest(payload, { secret: wrong }), resendSecret, 401],
    [emailRequest(payload, { age: 600 }), resendSecret, 401],
    [new Request("https://example.com", { method: "POST", body: "{}" }), resendSecret, 401],
    [emailRequest(payload), "", 503],
  ]) {
    const db = emailDb();
    const res = await handleResendWebhook(request, { secret, admin: db.admin });
    assert.equal(res.status, status);
    assert.equal(db.calls.length, 0);
  }
});

test("Resend database failure returns an error so the event is retried", async () => {
  const db = emailDb("record_resend_suppression");
  const res = await handleResendWebhook(emailRequest(email("email.complained")), { secret: resendSecret, admin: db.admin });
  assert.equal(res.status, 500);
  assert.equal(db.calls.length, 1);
});

function stripeFixture({ fail = false } = {}) {
  const claimed = new Set();
  const recorded = [];
  let shouldFail = fail;
  const supabase = {
    from(table) {
      assert.equal(table, "processed_stripe_events");
      return {
        insert: async ({ event_id }) => {
          if (claimed.has(event_id)) return { error: { code: "23505" } };
          claimed.add(event_id);
          return { error: null };
        },
        delete: () => ({
          eq: async (_column, id) => {
            claimed.delete(id);
            return { error: null };
          },
        }),
      };
    },
    rpc: async (name, args) => {
      assert.equal(name, "record_stripe_payment_issue");
      if (shouldFail) {
        shouldFail = false;
        return { error: { message: "database unavailable" } };
      }
      recorded.push(args.p_event);
      return { data: { recorded: true }, error: null };
    },
  };
  const fakeStripe = {
    checkout: { sessions: { list: async () => ({ data: [{ id: "cs_fixture", subscription: null }] }) } },
    invoicePayments: { list: async () => ({ data: [{ invoice: "in_fixture", status: "paid" }] }) },
    invoices: { retrieve: async () => ({ id: "in_fixture", parent: { subscription_details: { subscription: "sub_fixture" } } }) },
  };
  const db = createSupabaseStripeDb(supabase, fakeStripe);
  async function post(type, object, secret = stripeSecret) {
    const rawBody = JSON.stringify({ id: "evt_" + type, type, created: 1800000000, livemode: false, data: { object } });
    const signature = stripe.webhooks.generateTestHeaderString({ payload: rawBody, secret });
    return handleSignedStripeWebhook({ rawBody, signature, webhookSecret: stripeSecret, stripe, db });
  }
  return { post, recorded };
}

test("Stripe disputes are signed, linked to purchases, and processed once", async () => {
  const f = stripeFixture();
  const dispute = {
    id: "dp_fixture", amount: 1500, currency: "usd", status: "needs_response",
    reason: "fraudulent", charge: "ch_fixture", payment_intent: "pi_fixture",
    evidence_details: { due_by: 1800100000 },
    evidence: { customer_email_address: "private@example.com" },
  };
  assert.equal((await f.post("charge.dispute.created", dispute, "whsec_wrong")).status, 400);
  assert.equal(f.recorded.length, 0);
  assert.equal((await f.post("charge.dispute.created", dispute)).status, 200);
  assert.deepEqual((await f.post("charge.dispute.created", dispute)).body, { received: true, duplicate: true });
  assert.equal(f.recorded.length, 1);
  const saved = f.recorded[0];
  assert.deepEqual(saved.session_ids, ["cs_fixture"]);
  assert.deepEqual(saved.invoice_ids, ["in_fixture"]);
  assert.deepEqual(saved.subscription_ids, ["sub_fixture"]);
  assert.equal(saved.payment_intent_id, "pi_fixture");
  assert.equal(JSON.stringify(saved).includes("private@example.com"), false);
  assert.equal((await f.post("charge.dispute.closed", { ...dispute, status: "won" })).status, 200);
  assert.equal(f.recorded[1].data.object.status, "won");
});

test("Stripe reversed transfers are recorded and failed writes can be retried", async () => {
  const f = stripeFixture({ fail: true });
  const transfer = { id: "tr_fixture", amount: 1000, amount_reversed: 1000, reversed: true, currency: "usd", metadata: { payout_id: "payout_fixture" } };
  assert.equal((await f.post("transfer.reversed", transfer)).status >= 500, true);
  assert.equal((await f.post("transfer.reversed", transfer)).status, 200);
  assert.equal(f.recorded.length, 1);
  assert.equal(f.recorded[0].data.object.metadata.payout_id, "payout_fixture");
});
