import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { alertBody, buildReport, isNoise, LIMITS } from "../_shared/client-error.mjs";

// Public on purpose: a crash can happen before sign-in. Abuse limits are the
// body size cap, 30 reports per 10 minutes per IP, and the daily alert cap.
// Secrets: CRASH_ALERT_WEBHOOK_URL, CRASH_ALERT_WEBHOOK_SECRET. Optional: CRASH_ALERT_DAILY_CAP (default 20).

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function postAlert(url: string, secret: string, body: unknown): Promise<number> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + secret },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    });
    await res.body?.cancel();
    return res.status;
  } catch {
    return 0;
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const length = Number(req.headers.get("content-length") ?? 0);
  if (length > LIMITS.body) return json({ error: "Too large" }, 413);
  const text = await req.text();
  if (text.length > LIMITS.body) return json({ error: "Too large" }, 413);

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return json({ error: "Bad request" }, 400);
  }
  const report = await buildReport(raw);
  if (!report) return json({ error: "Bad request" }, 400);
  if (isNoise(report)) return json({ status: "ignored" }, 202);

  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", serviceKey);
  const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
  const ipHash = (await sha256Hex(ip + ":" + serviceKey)).slice(0, 16);

  const webhookUrl = Deno.env.get("CRASH_ALERT_WEBHOOK_URL") ?? "";
  const webhookSecret = Deno.env.get("CRASH_ALERT_WEBHOOK_SECRET") ?? "";
  const configuredCap = Number(Deno.env.get("CRASH_ALERT_DAILY_CAP") ?? 20);
  const cap = webhookUrl && webhookSecret && Number.isFinite(configuredCap) ? Math.max(0, Math.floor(configuredCap)) : 0;

  const { data, error } = await admin.rpc("record_client_error", {
    p_fingerprint: report.fingerprint,
    p_message: report.message,
    p_stack: report.stack,
    p_route: report.route,
    p_source: report.source,
    p_app_version: report.app_version,
    p_platform: report.platform,
    p_user_id: report.user_id,
    p_ip_hash: ipHash,
    p_daily_cap: cap,
  });
  if (error || !data) {
    console.error("record_client_error failed", error?.code ?? "no data");
    return json({ status: "error" }, 500);
  }

  let forwarded = false;
  if (data.forward && data.group) {
    const status = await postAlert(webhookUrl, webhookSecret, alertBody(data.reason, data.group));
    forwarded = status >= 200 && status < 300;
    console.log("crash alert", data.reason, "http", status);
    await admin.rpc("client_error_forward_result", { p_forward_id: data.forward_id, p_status: status });
  }
  return json({ status: data.status, forwarded, reason: data.reason ?? null }, 202);
});
