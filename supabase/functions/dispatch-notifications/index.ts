import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  requireInternalSecret,
  requestRole,
  requireUserOrService,
} from "../_shared/require-caller.ts";
import { DEFAULT_EMAIL_FROM, runEmailQueue, sendWithResend } from "../_shared/email-queue-dispatch.mjs";
import { dispatchNotificationOutbox } from "../_shared/notification-dispatcher.mjs";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-internal-secret",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const internalDenied = requireInternalSecret(req, corsHeaders);
  const isInternal = internalDenied === null;
  if (!isInternal) {
    const denied = requireUserOrService(req, corsHeaders);
    if (denied) return denied;
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const supabase = createClient(supabaseUrl, serviceKey);

    let body: Record<string, unknown> = {};
    try {
      body = await req.json();
    } catch {
      body = {};
    }

    const isPrivileged = isInternal || requestRole(req) === "service_role";
    const notificationIds = Array.isArray(body.notification_ids)
      ? body.notification_ids.filter((id): id is string => typeof id === "string" && id.length > 0).slice(0, 50)
      : null;
    const skipGraceWindow = isPrivileged && body.skip_grace_window === true;

    const stats = await dispatchNotificationOutbox({
      supabase,
      supabaseUrl,
      notificationIds,
      skipGraceWindow,
      sendPush: async (payload: Record<string, unknown>) => {
        const { data, error } = await supabase.functions.invoke("send-push-notification", {
          body: payload,
        });
        if (error) throw error;
        return data;
      },
      enqueueEmail: async (payload: Record<string, unknown>) => {
        const { error } = await supabase.rpc("enqueue_email", {
          queue_name: "transactional_emails",
          payload,
        });
        if (error) throw error;
      },
      flushEmailQueue: async () => {
        const resendKey = Deno.env.get("RESEND_API_KEY");
        if (!resendKey) return;
        const emailFrom = Deno.env.get("EMAIL_FROM") || DEFAULT_EMAIL_FROM;
        await runEmailQueue({
          supabase,
          sendEmail: (payload: Record<string, unknown>) => sendWithResend(resendKey, emailFrom, payload),
        });
      },
    });

    return new Response(JSON.stringify({ success: true, ...stats }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("dispatch-notifications failed", error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : "Dispatch failed" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
