import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getBearerUser, requestRole, requireUserOrService } from "../_shared/require-caller.ts";
import { escapeHtml, noticeForUser } from "../_shared/notification-auth.mjs";
import { buildNotificationEmailHtml, resolveNotificationPrefs } from "../_shared/notification-dispatcher.mjs";
import { httpStatusForError } from "../_shared/http-error.mjs";

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
const EMAIL_FROM = "ETHER <notifications@etherbylcove.com>";

// Validate sender email - block @resend.dev domain
const validateSenderEmail = (from: string): void => {
  if (from.includes("@resend.dev")) {
    throw new Error("Invalid sender domain: @resend.dev is not allowed. Use verified domain @etherbylcove.com");
  }
};

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface NotificationEmailRequest {
  user_id: string;
  notification_type: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
}

const getEmailTemplate = (type: string, title: string, body: string) => {
  const typeColors: Record<string, string> = {
    message: "#E91E63",
    like: "#E91E63",
    comment: "#2196F3",
    project_invite: "#4CAF50",
    item_invite: "#4CAF50",
    event_reminder: "#FF9800",
    live_stream: "#F44336",
  };

  const color = typeColors[type] || "#E91E63";

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
      </head>
      <body style="margin: 0; padding: 0; background-color: #1a1a1a; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
        <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #1a1a1a; padding: 40px 20px;">
          <tr>
            <td align="center">
              <table width="600" cellpadding="0" cellspacing="0" style="background-color: #2a2520; border-radius: 16px; overflow: hidden;">
                <tr>
                  <td style="padding: 40px; text-align: center;">
                    <div style="width: 60px; height: 60px; background: ${color}; border-radius: 50%; margin: 0 auto 20px; display: flex; align-items: center; justify-content: center;">
                      <img src="https://etherbylcove.com/lc-logo-white.png" alt="LC" width="24" height="24" style="width: 24px; height: 24px; display: inline-block; vertical-align: middle;" />
                    </div>
                    <h1 style="color: #ffffff; font-size: 24px; margin: 0 0 16px; font-weight: 600;">
                      ${escapeHtml(title)}
                    </h1>
                    <p style="color: #a0a0a0; font-size: 16px; line-height: 1.6; margin: 0 0 30px;">
                      ${escapeHtml(body)}
                    </p>
                    <a href="https://etherbylcove.com/notifications" 
                       style="display: inline-block; background: ${color}; color: white; text-decoration: none; padding: 14px 32px; border-radius: 8px; font-weight: 600; font-size: 14px;">
                      View in App
                    </a>
                  </td>
                </tr>
                <tr>
                  <td style="padding: 20px 40px; background-color: #1f1a17; text-align: center;">
                    <p style="color: #666; font-size: 12px; margin: 0;">
                      ETHER Creative Collective
                    </p>
                    <p style="color: #555; font-size: 11px; margin: 8px 0 0;">
                      You can manage your notification preferences in the app settings.
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </body>
    </html>
  `;
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const denied = requireUserOrService(req, corsHeaders);
  if (denied) return denied;

  try {
    const supabaseClient = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    const requestBody: NotificationEmailRequest = await req.json();
    const { user_id, notification_type } = requestBody;
    let { title, body, data } = requestBody;

    const role = requestRole(req);
    if (role !== "service_role") {
      const callerId = await getBearerUser(req.headers.get("Authorization"), supabaseClient);
      const notice = await noticeForUser(supabaseClient, {
        callerId,
        recipientId: user_id,
        notificationType: notification_type,
        data,
      });
      if (!notice.ok) {
        return new Response(JSON.stringify({ error: notice.error }), {
          status: notice.status,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      title = notice.title;
      body = notice.body;
      data = notice.data;
    }

    if (!user_id || !title) {
      return new Response(JSON.stringify({ error: "user_id and title are required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    validateSenderEmail(EMAIL_FROM);

    console.log("Sending notification email for user:", user_id, "type:", notification_type);

    // Get user email from auth
    const { data: userData, error: userError } = await supabaseClient.auth.admin.getUserById(user_id);
    
    if (userError || !userData?.user?.email) {
      console.error("Could not get user email:", userError);
      return new Response(
        JSON.stringify({ error: "User not found or no email" }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Check suppression list
    const recipientEmail = userData.user.email.trim().toLowerCase();
    const { data: suppressed } = await supabaseClient
      .from("suppressed_emails")
      .select("id")
      .eq("email", recipientEmail)
      .maybeSingle();
    if (suppressed) {
      return new Response(
        JSON.stringify({ message: "Recipient email is suppressed" }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Check if email notifications are enabled (default true when no preferences row exists)
    const { data: prefs } = await supabaseClient
      .from("notification_preferences")
      .select("*")
      .eq("user_id", user_id)
      .maybeSingle();
    const resolved = resolveNotificationPrefs(prefs);

    if (!resolved.emailEnabled) {
      console.log("Email notifications disabled for user:", user_id);
      return new Response(
        JSON.stringify({ message: "Email notifications disabled" }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    if (!resolved.isTypeEnabled(notification_type)) {
      return new Response(
        JSON.stringify({ message: `${notification_type} notifications disabled` }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Check if this specific notification type is enabled
    const typePreferenceMap: Record<string, string> = {
      message: "messages_enabled",
      like: "likes_enabled",
      comment: "comments_enabled",
      project_invite: "project_invites_enabled",
        item_invite: "project_invites_enabled",
      event_reminder: "event_reminders_enabled",
      live_stream: "live_streams_enabled",
      admin: "admin_enabled",
    };

    const prefKey = typePreferenceMap[notification_type];
    if (prefKey && prefs[prefKey] === false) {
      console.log(`Notification type ${notification_type} disabled for user:`, user_id);
      return new Response(
        JSON.stringify({ message: `${notification_type} notifications disabled` }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const { data: existingToken } = await supabaseClient
      .from("email_unsubscribe_tokens")
      .select("token")
      .eq("email", recipientEmail)
      .is("used_at", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    let unsubToken = existingToken?.token as string | undefined;
    if (!unsubToken) {
      const bytes = new Uint8Array(24);
      crypto.getRandomValues(bytes);
      unsubToken = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
      await supabaseClient.from("email_unsubscribe_tokens").insert({ token: unsubToken, email: recipientEmail });
    }
    const supabaseUrl = (Deno.env.get("SUPABASE_URL") ?? "").replace(/\/$/, "");
    const unsubscribeUrl = supabaseUrl ? `${supabaseUrl}/functions/v1/handle-email-unsubscribe?token=${unsubToken}` : undefined;
    const html = buildNotificationEmailHtml({ type: notification_type, title, body, unsubscribeUrl });

    const emailResponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${RESEND_API_KEY}`,
      },
      body: JSON.stringify({
        from: EMAIL_FROM,
        to: [recipientEmail],
        subject: title,
        html,
        headers: unsubscribeUrl ? {
          "List-Unsubscribe": `<${unsubscribeUrl}>`,
          "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        } : undefined,
      }),
    });

    const emailData = await emailResponse.json();
    
    if (!emailResponse.ok) {
      console.error("Email send failed:", emailData);
      return new Response(
        JSON.stringify({ error: "Failed to send email", details: emailData }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    
    console.log("Email sent successfully:", emailData);

    return new Response(
      JSON.stringify({ success: true, emailId: emailData.id }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    console.error("Error sending notification email:", errorMessage);
    return new Response(
      JSON.stringify({ error: errorMessage }),
      { status: httpStatusForError(error), headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
