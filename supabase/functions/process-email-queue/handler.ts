import { requireInternalSecret } from "../_shared/require-caller.ts";
import { runEmailQueue } from "../_shared/email-queue-dispatch.mjs";
import { dispatchMemberApplicationPushes } from "../_shared/member-application-push.mjs";
import { dispatchMemberApprovalPushes } from "../_shared/member-approval-push.mjs";
import { dispatchNotificationOutbox } from "../_shared/notification-dispatcher.mjs";

const jsonHeaders = { "Content-Type": "application/json" };

export type EmailQueueDeps = {
  supabase: {
    from: (table: string) => unknown;
    rpc: (name: string, args: Record<string, unknown>) => Promise<{ data?: unknown; error?: unknown }>;
  };
  supabaseUrl?: string;
  sendEmail: (payload: Record<string, unknown>) => Promise<void>;
  sendPush?: (payload: Record<string, unknown>) => Promise<void>;
  /** Raw send-push-notification response; the approval & notification workers read `sent` themselves. */
  deliverPush?: (payload: Record<string, unknown>) => Promise<unknown>;
  sleep?: (ms: number) => Promise<void>;
};

function configError(): Response {
  return new Response(JSON.stringify({ error: "Server configuration error" }), {
    status: 500,
    headers: jsonHeaders,
  });
}

export async function handleEmailQueueRequest(
  req: Request,
  deps?: EmailQueueDeps,
): Promise<Response> {
  const denied = requireInternalSecret(req, jsonHeaders);
  if (denied) return denied;

  if (!deps) return configError();

  // First dispatch unified notification outbox (push-first, then email fallback after grace window)
  // so any fallback emails enqueued here are immediately sent by runEmailQueue below.
  if (deps.deliverPush) {
    try {
      await dispatchNotificationOutbox({
        supabase: deps.supabase,
        supabaseUrl: deps.supabaseUrl ?? (typeof Deno !== "undefined" ? Deno.env.get("SUPABASE_URL") ?? "" : ""),
        sendPush: deps.deliverPush,
        enqueueEmail: async (payload: Record<string, unknown>) => {
          const { error } = await deps.supabase.rpc("enqueue_email", {
            queue_name: "transactional_emails",
            payload,
          });
          if (error) throw error;
        },
      });
    } catch (error) {
      console.error("Notification outbox worker failed", error);
    }
  }

  const result = await runEmailQueue(deps);
  // Push is a separate durable outbox: email delivery succeeds independently.
  if (deps.sendPush) {
    try {
      await dispatchMemberApplicationPushes({ supabase: deps.supabase, sendPush: deps.sendPush });
    } catch (error) {
      console.error("Application push worker failed", error);
    }
  }
  if (deps.deliverPush) {
    try {
      await dispatchMemberApprovalPushes({ supabase: deps.supabase, deliverPush: deps.deliverPush });
    } catch (error) {
      console.error("Approval push worker failed", error);
    }
  }
  return result;
}
