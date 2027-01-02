import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.2";
import { requireInternalSecret } from "../_shared/require-caller.ts";
import { partyInviteMessages, partyReminderMessages, UUID_RE } from "../_shared/listening-party.mjs";

// Listening-party notices.
//   { mode: "invite", party_id } with the host's JWT: invite guests of a scheduled
//     party (push, in-app, email). Each guest is claimed once in the database.
//   { mode: "due" } with x-internal-secret (pg_cron wake): start-time reminders.
// Push goes through send-push-notification, which applies the person's
// notification settings; email goes through the existing transactional queue.
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-internal-secret, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Content-Type": "application/json",
};
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { headers, status });

type Admin = ReturnType<typeof createClient>;

async function push(admin: Admin, userId: string, msg: { title: string; body: string; url: string; notification_type: string; data: Record<string, unknown> }) {
  const { error } = await admin.functions.invoke("send-push-notification", { body: { user_id: userId, ...msg } });
  return !error;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);
  try {
    const body = await req.json().catch(() => ({}));
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    if (body?.mode === "due") {
      // Its own secret (also stored in listening_party_runtime for the pg_cron wake), not the shared internal one.
      const denied = requireInternalSecret(req, headers, "LISTENING_PARTY_NOTIFY_SECRET");
      if (denied) return denied;
      const { data: rows, error } = await admin.rpc("claim_listening_party_reminders");
      if (error) throw error;
      let inApp = 0, pushed = 0;
      for (const row of (rows ?? []) as { party_id: string; user_id: string; host_name: string; title: string; wants_push: boolean }[]) {
        const msg = partyReminderMessages({ partyId: row.party_id, hostName: row.host_name, title: row.title });
        const { error: insertError } = await admin.from("notifications").insert({ user_id: row.user_id, ...msg.inApp });
        if (!insertError) inApp++;
        if (row.wants_push && await push(admin, row.user_id, msg.push)) pushed++;
      }
      return reply({ ok: true, reminders: (rows ?? []).length, inApp, push: pushed });
    }

    if (body?.mode === "invite") {
      const partyId = body?.party_id;
      if (typeof partyId !== "string" || !UUID_RE.test(partyId)) return reply({ error: "Invalid party" }, 400);
      const authorization = req.headers.get("Authorization") || "";
      const userClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: authorization } } });
      const { data: auth, error: authError } = await userClient.auth.getUser(authorization.replace(/^Bearer /i, ""));
      if (authError || !auth.user) return reply({ error: "Sign in first" }, 401);
      const { data: party, error: partyError } = await admin.from("listening_parties").select("host_id, starts_at").eq("id", partyId).maybeSingle();
      if (partyError) throw partyError;
      if (!party || party.host_id !== auth.user.id) return reply({ error: "Only the host can send invites" }, 403);
      if (!party.starts_at) return reply({ ok: true, invited: 0, note: "Parties without a start time are announced by their chat card." });
      const { data: rows, error } = await admin.rpc("claim_listening_party_invites", { p_party: partyId });
      if (error) throw error;
      let inApp = 0, pushed = 0, emailed = 0;
      for (const row of (rows ?? []) as { user_id: string; email: string | null; host_name: string; title: string; starts_at: string; starts_tz: string | null; wants_push: boolean; wants_email: boolean }[]) {
        const msg = partyInviteMessages({ partyId, hostName: row.host_name, title: row.title, startsAt: row.starts_at, startsTz: row.starts_tz });
        const { error: insertError } = await admin.from("notifications").insert({ user_id: row.user_id, ...msg.inApp });
        if (!insertError) inApp++;
        if (row.wants_push && await push(admin, row.user_id, msg.push)) pushed++;
        if (row.wants_email && row.email) {
          const key = `party-invite-${partyId}-${row.user_id}`;
          const { error: enqueueError } = await admin.rpc("enqueue_email", {
            queue_name: "transactional_emails",
            payload: { message_id: key, to: row.email, subject: msg.email.subject, html: msg.email.html, text: msg.email.text, purpose: "transactional", label: "listening-party-invite", idempotency_key: key, queued_at: new Date().toISOString() },
          });
          if (!enqueueError) emailed++;
        }
      }
      return reply({ ok: true, invited: (rows ?? []).length, inApp, push: pushed, email: emailed });
    }

    return reply({ error: "Unknown mode" }, 400);
  } catch (error) {
    console.error("[NOTIFY-LISTENING-PARTY] Failed", error instanceof Error ? error.message : "Unknown error");
    return reply({ error: "Could not send party notices" }, 500);
  }
});
