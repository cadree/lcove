import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  buildNotificationEmailHtml,
  dispatchNotificationOutbox,
  extractMentions,
  resolveNotificationPrefs,
  throttleSpecForNotification,
} from "../../supabase/functions/_shared/notification-dispatcher.mjs";

function makeMockSupabase(state: {
  outbox: Record<string, unknown>[];
  notifications: Record<string, Record<string, unknown>>;
  participants?: Record<string, Record<string, unknown>>;
  prefs?: Record<string, unknown> | null;
  email?: string;
  suppressed?: boolean;
  throttleAllowed?: boolean;
}) {
  const updates: Array<{ table: string; id: string; patch: Record<string, unknown> }> = [];
  const insertedTokens: Record<string, unknown>[] = [];

  const supabase = {
    auth: {
      admin: {
        getUserById: async () => ({
          data: { user: state.email ? { email: state.email } : null },
        }),
      },
    },
    rpc: async (name: string) => {
      if (name === "claim_notification_email_window") {
        return { data: state.throttleAllowed ?? true, error: null };
      }
      return { data: null, error: null };
    },
    from: (table: string) => {
      const filters: Record<string, unknown> = {};
      const chain = {
        select: () => chain,
        or: () => chain,
        order: () => chain,
        limit: () => chain,
        in: (_col: string, vals: string[]) => {
          filters.in = vals;
          return chain;
        },
        eq: (col: string, val: unknown) => {
          filters[col] = val;
          return chain;
        },
        is: () => chain,
        update: (patch: Record<string, unknown>) => ({
          eq: async (_col: string, id: string) => {
            updates.push({ table, id, patch });
            return { error: null };
          },
        }),
        insert: async (row: Record<string, unknown>) => {
          if (table === "email_unsubscribe_tokens") insertedTokens.push(row);
          return { error: null };
        },
        maybeSingle: async () => {
          if (table === "notifications") return { data: state.notifications[String(filters.id)] ?? null, error: null };
          if (table === "conversation_participants") return { data: state.participants?.[String(filters.conversation_id)] ?? null, error: null };
          if (table === "notification_preferences") return { data: state.prefs ?? null, error: null };
          if (table === "suppressed_emails") return { data: state.suppressed ? { id: "s1" } : null, error: null };
          if (table === "email_unsubscribe_tokens") return { data: null, error: null };
          return { data: null, error: null };
        },
        then: (resolve: (v: unknown) => void) => {
          if (table === "notification_outbox") {
            const inVals = filters.in as string[] | undefined;
            const rows = inVals ? state.outbox.filter((r) => inVals.includes(String(r.notification_id))) : state.outbox;
            resolve({ data: rows, error: null });
          } else {
            resolve({ data: [], error: null });
          }
        },
      };
      return chain;
    },
  };

  return { supabase, updates, insertedTokens };
}

describe("notification-dispatcher", () => {
  test("defaults preferences to enabled when no notification_preferences row exists", () => {
    const resolved = resolveNotificationPrefs(null);
    assert.equal(resolved.pushEnabled, true);
    assert.equal(resolved.emailEnabled, true);
    assert.equal(resolved.isTypeEnabled("message"), true);
    assert.equal(resolved.isTypeEnabled("trip_escrow"), true);
    assert.equal(resolved.isTypeEnabled("role_request"), true);
  });

  test("extracts @mentions cleanly", () => {
    assert.deepEqual(extractMentions("Hey @Ada_C and @nico-1, check test@email.com"), ["ada_c", "nico-1"]);
    assert.deepEqual(extractMentions("no mentions here"), []);
  });

  test("suppresses email when push succeeds", async () => {
    const { supabase, updates } = makeMockSupabase({
      outbox: [{
        id: "ob-1", notification_id: "n-1", user_id: "u-1", notification_type: "message",
        conversation_id: "c-1", push_status: "pending", push_sent_count: 0,
        email_status: "pending", email_eligible_at: "2027-01-01T00:00:00Z",
      }],
      notifications: {
        "n-1": { id: "n-1", user_id: "u-1", type: "message", title: "Nico", body: "yo", data: { conversation_id: "c-1" }, read_at: null, created_at: "2027-01-01T00:00:00Z" },
      },
      email: "ada@example.com",
    });

    const emails: unknown[] = [];
    const stats = await dispatchNotificationOutbox({
      supabase,
      supabaseUrl: "https://example.supabase.co",
      sendPush: async () => ({ sent: 1, total: 1 }),
      enqueueEmail: async (p: unknown) => { emails.push(p); },
      now: new Date("2027-01-01T00:05:00Z"),
    });

    assert.equal(stats.pushSent, 1);
    assert.equal(stats.emailSuppressedByPush, 1);
    assert.equal(stats.emailEnqueued, 0);
    assert.equal(emails.length, 0);
    assert.equal(updates.some((u) => u.patch.email_status === "suppressed_by_push"), true);
  });

  test("falls back to email with unsubscribe link when user has no push subscription", async () => {
    const { supabase } = makeMockSupabase({
      outbox: [{
        id: "ob-2", notification_id: "n-2", user_id: "u-1", notification_type: "message",
        conversation_id: "c-1", push_status: "pending", push_sent_count: 0,
        email_status: "pending", email_eligible_at: "2027-01-01T00:00:00Z",
      }],
      notifications: {
        "n-2": { id: "n-2", user_id: "u-1", type: "message", title: "Nico", body: "Hey Ada", data: { conversation_id: "c-1" }, read_at: null, created_at: "2027-01-01T00:00:00Z" },
      },
      email: "ada@example.com",
    });

    const emails: Record<string, unknown>[] = [];
    const stats = await dispatchNotificationOutbox({
      supabase,
      supabaseUrl: "https://example.supabase.co",
      sendPush: async () => ({ sent: 0, total: 0 }),
      enqueueEmail: async (p: Record<string, unknown>) => { emails.push(p); },
      now: new Date("2027-01-01T00:05:00Z"),
    });

    assert.equal(stats.pushNoSub, 1);
    assert.equal(stats.emailEnqueued, 1);
    assert.equal(emails.length, 1);
    const payload = emails[0];
    assert.equal(payload.to, "ada@example.com");
    assert.equal(payload.idempotency_key, "notif-n-2");
    assert.match(String((payload.headers as Record<string, string>)["List-Unsubscribe"]), /handle-email-unsubscribe\?token=/);
    assert.match(String(payload.html), /Unsubscribe from notification emails/);
  });

  test("suppresses both push and email for muted conversations", async () => {
    const { supabase } = makeMockSupabase({
      outbox: [{
        id: "ob-3", notification_id: "n-3", user_id: "u-1", notification_type: "message",
        conversation_id: "c-muted", push_status: "pending", push_sent_count: 0,
        email_status: "pending", email_eligible_at: "2027-01-01T00:00:00Z",
      }],
      notifications: {
        "n-3": { id: "n-3", user_id: "u-1", type: "message", title: "Nico", body: "ping", data: { conversation_id: "c-muted" }, read_at: null, created_at: "2027-01-01T00:00:00Z" },
      },
      participants: { "c-muted": { is_muted: true, last_read_at: null } },
      email: "ada@example.com",
    });

    let pushed = 0;
    let emailed = 0;
    const stats = await dispatchNotificationOutbox({
      supabase,
      supabaseUrl: "https://example.supabase.co",
      sendPush: async () => { pushed += 1; return { sent: 1 }; },
      enqueueEmail: async () => { emailed += 1; },
      now: new Date("2027-01-01T00:05:00Z"),
    });

    assert.equal(stats.emailSuppressedMuted, 1);
    assert.equal(pushed, 0);
    assert.equal(emailed, 0);
  });

  test("suppresses email when user read the conversation in-app", async () => {
    const { supabase } = makeMockSupabase({
      outbox: [{
        id: "ob-4", notification_id: "n-4", user_id: "u-1", notification_type: "message",
        conversation_id: "c-read", push_status: "no_subscription", push_sent_count: 0,
        email_status: "pending", email_eligible_at: "2027-01-01T00:02:00Z",
      }],
      notifications: {
        "n-4": { id: "n-4", user_id: "u-1", type: "message", title: "Nico", body: "hi", data: { conversation_id: "c-read" }, read_at: null, created_at: "2027-01-01T00:00:00Z" },
      },
      participants: { "c-read": { is_muted: false, last_read_at: "2027-01-01T00:01:00Z" } },
      email: "ada@example.com",
    });

    let emailed = 0;
    const stats = await dispatchNotificationOutbox({
      supabase,
      supabaseUrl: "https://example.supabase.co",
      sendPush: async () => ({ sent: 0 }),
      enqueueEmail: async () => { emailed += 1; },
      now: new Date("2027-01-01T00:05:00Z"),
    });

    assert.equal(stats.emailSuppressedRead, 1);
    assert.equal(emailed, 0);
  });

  test("suppresses email when throttled within window", async () => {
    const { supabase } = makeMockSupabase({
      outbox: [{
        id: "ob-5", notification_id: "n-5", user_id: "u-1", notification_type: "message",
        conversation_id: "c-1", push_status: "no_subscription", push_sent_count: 0,
        email_status: "pending", email_eligible_at: "2027-01-01T00:00:00Z",
      }],
      notifications: {
        "n-5": { id: "n-5", user_id: "u-1", type: "message", title: "Nico", body: "second msg", data: { conversation_id: "c-1" }, read_at: null, created_at: "2027-01-01T00:00:00Z" },
      },
      email: "ada@example.com",
      throttleAllowed: false,
    });

    let emailed = 0;
    const stats = await dispatchNotificationOutbox({
      supabase,
      supabaseUrl: "https://example.supabase.co",
      sendPush: async () => ({ sent: 0 }),
      enqueueEmail: async () => { emailed += 1; },
      now: new Date("2027-01-01T00:05:00Z"),
    });

    assert.equal(stats.emailSuppressedThrottled, 1);
    assert.equal(emailed, 0);
  });

  test("builds mobile-safe escaped HTML with unsubscribe link", () => {
    const html = buildNotificationEmailHtml({
      type: "trip_escrow",
      title: "Action <needed>",
      body: "Pay & confirm",
      ctaUrl: "https://etherbylcove.com/travel",
      unsubscribeUrl: "https://example.supabase.co/functions/v1/handle-email-unsubscribe?token=abc",
    });
    assert.ok(html.includes("Action &lt;needed&gt;"));
    assert.ok(html.includes("Pay &amp; confirm"));
    assert.ok(html.includes("max-width:560px"));
    assert.ok(html.includes("handle-email-unsubscribe?token=abc"));
    assert.equal(throttleSpecForNotification({ id: "x", type: "message", data: { conversation_id: "c1" } }).key, "chat:c1");
  });
});
