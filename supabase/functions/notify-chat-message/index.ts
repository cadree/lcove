import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { jwtSubject, requestRole, requireUserOrService } from "../_shared/require-caller.ts";
import { messageNoticePreview } from "../_shared/ether-card-preview.mjs";
import { DEFAULT_EMAIL_FROM, runEmailQueue, sendWithResend } from "../_shared/email-queue-dispatch.mjs";
import {
  dispatchNotificationOutbox,
  extractMentions,
  resolveNotificationPrefs,
} from "../_shared/notification-dispatcher.mjs";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const denied = requireUserOrService(req, corsHeaders);
  if (denied) return denied;

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const supabase = createClient(supabaseUrl, serviceKey);

    const body = await req.json();
    const conversationId = String(body.conversation_id ?? "");
    const messageId = String(body.message_id ?? "");
    if (!conversationId || !messageId) {
      return new Response(JSON.stringify({ error: "conversation_id and message_id are required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: message, error: messageError } = await supabase
      .from("messages")
      .select("id, conversation_id, sender_id, content, media_type")
      .eq("id", messageId)
      .eq("conversation_id", conversationId)
      .is("deleted_at", null)
      .maybeSingle();

    if (messageError || !message) {
      return new Response(JSON.stringify({ error: "Message not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const role = requestRole(req);
    const callerId = jwtSubject(req.headers.get("Authorization"));
    if (role !== "service_role" && message.sender_id !== callerId) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: participants, error: participantError } = await supabase
      .from("conversation_participants")
      .select("user_id, is_muted")
      .eq("conversation_id", conversationId);

    if (participantError) throw participantError;

    const callerIsMember = (participants ?? []).some((row) => row.user_id === message.sender_id);
    if (!callerIsMember) {
      return new Response(JSON.stringify({ error: "Sender is not a member of this chat" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: senderProfile } = await supabase
      .from("profiles")
      .select("display_name")
      .eq("user_id", message.sender_id)
      .maybeSingle();
    const senderName = senderProfile?.display_name || "Someone";
    const preview = messageNoticePreview(message);

    const { data: conversation } = await supabase
      .from("conversations")
      .select("name, type, parent_conversation_id")
      .eq("id", conversationId)
      .maybeSingle();
    const chatName = conversation?.name || null;

    // Detect @mentions among participants
    const mentions = extractMentions(message.content || "");
    const mentionedUserIds = new Set<string>();
    if (mentions.length > 0) {
      const recipientIds = (participants ?? [])
        .map((p) => p.user_id)
        .filter((uid) => uid !== message.sender_id);
      if (recipientIds.length > 0) {
        const { data: profiles } = await supabase
          .from("profiles")
          .select("user_id, username, display_name")
          .in("user_id", recipientIds);
        for (const p of profiles ?? []) {
          const uname = (p.username || "").toLowerCase().trim();
          const dname = (p.display_name || "").toLowerCase().trim().replace(/\s+/g, "");
          if ((uname && mentions.includes(uname)) || (dname && mentions.includes(dname))) {
            mentionedUserIds.add(p.user_id);
          }
        }
      }
    }

    const insertedIds: string[] = [];
    let skippedMuted = 0;

    for (const participant of participants ?? []) {
      if (participant.user_id === message.sender_id) continue;
      if (participant.is_muted === true) {
        skippedMuted += 1;
        continue;
      }

      const { data: prefsRow } = await supabase
        .from("notification_preferences")
        .select("*")
        .eq("user_id", participant.user_id)
        .maybeSingle();
      const prefs = resolveNotificationPrefs(prefsRow);

      const isMention = mentionedUserIds.has(participant.user_id);
      const notificationType = isMention ? "mention" : "message";
      if (!prefs.isTypeEnabled(notificationType)) continue;

      const title = isMention
        ? `${senderName} mentioned you`
        : chatName
          ? `${senderName} · ${chatName}`
          : senderName;

      const dedupeKey = `msg:${messageId}:${participant.user_id}`;
      const { data: inserted, error: insertError } = await supabase
        .from("notifications")
        .upsert(
          {
            user_id: participant.user_id,
            type: notificationType,
            title: title.slice(0, 120),
            body: preview,
            data: {
              conversation_id: conversationId,
              message_id: messageId,
              is_subchat: Boolean(conversation?.parent_conversation_id),
              path: `/messages?chat=${conversationId}`,
            },
            dedupe_key: dedupeKey,
          },
          { onConflict: "dedupe_key", ignoreDuplicates: true },
        )
        .select("id")
        .maybeSingle();

      if (!insertError && inserted?.id) {
        insertedIds.push(inserted.id);
      }
    }

    // Immediate push-first dispatch (email fallback waits grace window unless immediate)
    let dispatchStats: Record<string, unknown> = {};
    if (insertedIds.length > 0) {
      dispatchStats = await dispatchNotificationOutbox({
        supabase,
        supabaseUrl,
        notificationIds: insertedIds,
        skipGraceWindow: false,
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
    }

    return new Response(
      JSON.stringify({
        success: true,
        inApp: insertedIds.length,
        skippedMuted,
        notificationIds: insertedIds,
        ...dispatchStats,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  } catch (error) {
    console.error("notify-chat-message failed", error);
    return new Response(JSON.stringify({ error: "Failed to notify chat members" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
