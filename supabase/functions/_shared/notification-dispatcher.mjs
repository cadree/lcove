// Unified, idempotent push-first / email-fallback notification dispatcher.
// Pure ESM so both Deno edge functions and Node unit tests can import it.

export const ACTIVE_CHAT_WINDOW_MINUTES = 5;
export const PUSH_UNREAD_FALLBACK_MINUTES = 5;
export const STALE_PUSH_TOKEN_DAYS = 14;

export const PREF_COLUMN_BY_TYPE = {
  message: "messages_enabled",
  mention: "mentions_enabled",
  like: "likes_enabled",
  comment: "comments_enabled",
  follow: "follows_enabled",
  project_invite: "project_invites_enabled",
  project_client_invite: "project_invites_enabled",
  item_invite: "project_invites_enabled",
  collab_invite: "project_invites_enabled",
  event_reminder: "event_reminders_enabled",
  live_stream: "live_streams_enabled",
  admin: "admin_enabled",
  member_application: "new_member_applications_push_enabled",
  role_request: "group_roles_enabled",
  role_approved: "group_roles_enabled",
  role_rejected: "group_roles_enabled",
  task_claim: "group_roles_enabled",
  task_claim_reviewed: "group_roles_enabled",
  subchat_created: "messages_enabled",
  group_chat_invite_request: "group_roles_enabled",
  group_chat_invite_approved: "group_roles_enabled",
  trip_invite: "travel_escrow_enabled",
  trip_invite_accepted: "travel_escrow_enabled",
  trip_join_request: "travel_escrow_enabled",
  trip_task: "travel_escrow_enabled",
  trip_escrow: "travel_escrow_enabled",
};

const TYPE_COLORS = {
  message: "#E91E63",
  mention: "#E91E63",
  like: "#E91E63",
  comment: "#2196F3",
  follow: "#9C27B0",
  role_request: "#F59E0B",
  role_approved: "#10B981",
  role_rejected: "#6B7280",
  task_claim: "#F59E0B",
  task_claim_reviewed: "#10B981",
  subchat_created: "#6366F1",
  group_chat_invite_request: "#06B6D4",
  group_chat_invite_approved: "#10B981",
  trip_invite: "#06B6D4",
  trip_invite_accepted: "#10B981",
  trip_join_request: "#06B6D4",
  trip_task: "#06B6D4",
  trip_escrow: "#F59E0B",
  project_invite: "#4CAF50",
  item_invite: "#4CAF50",
  event_reminder: "#FF9800",
  live_stream: "#F44336",
};

export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Resolve user preferences with safe defaults (true when no row exists).
 */
export function resolveNotificationPrefs(row) {
  return {
    pushEnabled: row?.push_enabled ?? true,
    emailEnabled: row?.email_enabled ?? true,
    isTypeEnabled(notificationType) {
      const col = PREF_COLUMN_BY_TYPE[notificationType];
      if (!col || !row) return true;
      return row[col] !== false;
    },
  };
}

/**
 * Extract lowercase @handles from message text (e.g. "hey @ada_c check this").
 */
export function extractMentions(text) {
  if (typeof text !== "string" || !text.includes("@")) return [];
  const matches = new Set();
  const re = /(?:^|\s)@([a-zA-Z0-9._-]{2,32})/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    matches.add(m[1].toLowerCase());
  }
  return Array.from(matches);
}

/**
 * Determine throttle key and window (minutes) for email fallback.
 */
export function throttleSpecForNotification(notification) {
  const type = notification.type || "general";
  const data = notification.data && typeof notification.data === "object" ? notification.data : {};
  if ((type === "message" || type === "mention") && data.conversation_id) {
    return { key: `chat:${data.conversation_id}`, windowMinutes: 15 };
  }
  if (type === "like" || type === "comment" || type === "follow") {
    return { key: `type:${type}`, windowMinutes: 15 };
  }
  // Urgent/actionable events (escrow, roles, invites) get one email per notification id
  return { key: `event:${notification.id}`, windowMinutes: 60 };
}

/**
 * Build deep link URL inside Ether for a notification.
 */
export function notificationLink(notification, appOrigin = "https://etherbylcove.com") {
  const data = notification.data && typeof notification.data === "object" ? notification.data : {};
  if (typeof data.path === "string" && data.path.startsWith("/")) {
    return `${appOrigin}${data.path}`;
  }
  if (typeof data.conversation_id === "string" && data.conversation_id) {
    return `${appOrigin}/messages?chat=${data.conversation_id}`;
  }
  if (typeof data.trip_id === "string" && data.trip_id) {
    return `${appOrigin}/travel`;
  }
  return `${appOrigin}/notifications`;
}

/**
 * Responsive, mobile-safe dark Ether notification email with one-click unsubscribe.
 */
export function buildNotificationEmailHtml({
  type,
  title,
  body,
  ctaUrl,
  ctaLabel = "Open in Ether",
  unsubscribeUrl,
  footerNote,
}) {
  const color = TYPE_COLORS[type] || "#E91E63";
  const safeTitle = escapeHtml(title || "New notification");
  const safeBody = escapeHtml(body || "");
  const safeCta = escapeHtml(ctaUrl || "https://etherbylcove.com/notifications");
  const safeLabel = escapeHtml(ctaLabel);
  const safeFooter = footerNote
    ? `<p style="color:#8a8a8a;font-size:12px;line-height:1.5;margin:0 0 20px;">${escapeHtml(footerNote)}</p>`
    : "";
  const unsubBlock = unsubscribeUrl
    ? `<p style="color:#777;font-size:11px;margin:10px 0 0;"><a href="${escapeHtml(unsubscribeUrl)}" style="color:#aaa;text-decoration:underline;">Unsubscribe from notification emails</a></p>`
    : "";

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
</head>
<body style="margin:0;padding:0;background-color:#141414;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#141414;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background-color:#231f1c;border-radius:16px;overflow:hidden;border:1px solid #332e2a;">
          <tr>
            <td style="padding:32px 24px;text-align:center;">
              <div style="width:52px;height:52px;background:${color};border-radius:50%;margin:0 auto 18px;line-height:52px;text-align:center;">
                <img src="https://etherbylcove.com/lc-logo-white.png" alt="LC" width="22" height="22" style="width:22px;height:22px;vertical-align:middle;border:0;" />
              </div>
              <h1 style="color:#ffffff;font-size:20px;line-height:1.3;margin:0 0 12px;font-weight:600;word-break:break-word;">${safeTitle}</h1>
              <p style="color:#c2bcb7;font-size:15px;line-height:1.55;margin:0 0 24px;word-break:break-word;">${safeBody}</p>
              ${safeFooter}
              <a href="${safeCta}" style="display:inline-block;background:${color};color:#ffffff;text-decoration:none;padding:12px 28px;border-radius:8px;font-weight:600;font-size:14px;">${safeLabel}</a>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 24px;background-color:#1b1815;text-align:center;">
              <p style="color:#888;font-size:12px;margin:0;">ETHER Creative Collective</p>
              <p style="color:#666;font-size:11px;margin:6px 0 0;">Manage your notification preferences in Ether Settings.</p>
              ${unsubBlock}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

async function getOrCreateUnsubscribeToken(supabase, email) {
  const normalized = email.toLowerCase();
  const { data: existing } = await supabase
    .from("email_unsubscribe_tokens")
    .select("token, used_at")
    .eq("email", normalized)
    .is("used_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (existing?.token) return existing.token;

  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  const token = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

  const { error } = await supabase
    .from("email_unsubscribe_tokens")
    .insert({ token, email: normalized });
  if (error) return null;
  return token;
}

/**
 * Process pending rows in public.notification_outbox:
 * 1) Push first (APNs + Web Push via sendPush). If push succeeds (sent > 0), suppress email.
 * 2) Email fallback if push did not deliver (no token / disabled / failed), after grace window,
 *    provided notification wasn't read in-app, chat isn't muted, user isn't unsubscribed/suppressed,
 *    and throttle window allows it.
 */
export async function dispatchNotificationOutbox({
  supabase,
  supabaseUrl,
  sendPush,
  enqueueEmail,
  flushEmailQueue = null,
  notificationIds = null,
  skipGraceWindow = false,
  batchSize = 25,
  now = new Date(),
}) {
  const nowIso = now.toISOString();
  const stats = {
    processed: 0,
    pushSent: 0,
    pushNoSub: 0,
    pushFailed: 0,
    emailEnqueued: 0,
    emailSuppressedByPush: 0,
    emailDeferredAfterPush: 0,
    emailSuppressedRead: 0,
    emailSuppressedThrottled: 0,
    emailSuppressedMuted: 0,
    emailSuppressedPref: 0,
    emailSuppressedUnsub: 0,
  };

  let query = supabase
    .from("notification_outbox")
    .select("id, notification_id, user_id, notification_type, conversation_id, push_status, push_sent_count, email_status, email_eligible_at")
    .or("push_status.eq.pending,email_status.eq.pending")
    .order("created_at", { ascending: true })
    .limit(batchSize);

  if (Array.isArray(notificationIds) && notificationIds.length > 0) {
    query = query.in("notification_id", notificationIds);
  }

  const { data: rows, error } = await query;
  if (error || !rows || rows.length === 0) {
    return stats;
  }

  for (const row of rows) {
    stats.processed += 1;

    // Fetch underlying notification
    const { data: notif } = await supabase
      .from("notifications")
      .select("id, user_id, type, title, body, data, read_at, created_at")
      .eq("id", row.notification_id)
      .maybeSingle();

    if (!notif) {
      await supabase
        .from("notification_outbox")
        .update({ push_status: "skipped_pref", email_status: "skipped_pref", updated_at: nowIso })
        .eq("id", row.id);
      continue;
    }

    // Check conversation mute & read state
    let participant = null;
    if (row.conversation_id) {
      const { data: part } = await supabase
        .from("conversation_participants")
        .select("is_muted, last_read_at")
        .eq("conversation_id", row.conversation_id)
        .eq("user_id", row.user_id)
        .maybeSingle();
      participant = part;
    }

    if (participant?.is_muted === true) {
      await supabase
        .from("notification_outbox")
        .update({
          push_status: row.push_status === "pending" ? "skipped_muted" : row.push_status,
          email_status: row.email_status === "pending" ? "skipped_muted" : row.email_status,
          updated_at: nowIso,
        })
        .eq("id", row.id);
      stats.emailSuppressedMuted += 1;
      continue;
    }

    // Load user preferences (null row => all defaults true)
    const { data: prefsRow } = await supabase
      .from("notification_preferences")
      .select("*")
      .eq("user_id", row.user_id)
      .maybeSingle();
    const prefs = resolveNotificationPrefs(prefsRow);

    if (!prefs.isTypeEnabled(row.notification_type)) {
      await supabase
        .from("notification_outbox")
        .update({
          push_status: row.push_status === "pending" ? "skipped_pref" : row.push_status,
          email_status: row.email_status === "pending" ? "skipped_pref" : row.email_status,
          updated_at: nowIso,
        })
        .eq("id", row.id);
      stats.emailSuppressedPref += 1;
      continue;
    }

    // PHASE 1: PUSH FIRST
    let pushStatus = row.push_status;
    let emailStatus = row.email_status;
    let pushSentCount = row.push_sent_count || 0;
    let pushDeferredEmail = row.push_status === "sent" && pushSentCount > 0;

    if (pushStatus === "pending") {
      if (!prefs.pushEnabled) {
        pushStatus = "disabled";
        await supabase
          .from("notification_outbox")
          .update({ push_status: pushStatus, push_attempted_at: nowIso, updated_at: nowIso })
          .eq("id", row.id);
      } else {
        try {
          const link = notificationLink(notif, "");
          const pushRes = await sendPush({
            user_id: row.user_id,
            title: notif.title,
            body: notif.body || "",
            notification_type: row.notification_type,
            url: link,
            data: notif.data || {},
          });
          const sent = Number(pushRes?.sent ?? 0);
          const total = Number(pushRes?.total ?? pushRes?.subscriptions ?? 0);
          pushSentCount = sent;

          if (sent > 0) {
            pushStatus = "sent";
            stats.pushSent += 1;

            // Check if the user's newest push token was refreshed recently.
            // APNs returns 200 OK even for stale/silenced tokens, so we never
            // permanently kill email at T=0: fresh tokens get a 5-min unread
            // fallback check; stale tokens (>14d) fall back immediately.
            let tokenIsFresh = true;
            try {
              const { data: latestSub } = await supabase
                .from("push_subscriptions")
                .select("updated_at")
                .eq("user_id", row.user_id)
                .order("updated_at", { ascending: false })
                .limit(1)
                .maybeSingle();
              if (latestSub?.updated_at) {
                const ageMs = now.getTime() - new Date(latestSub.updated_at).getTime();
                tokenIsFresh = ageMs <= STALE_PUSH_TOKEN_DAYS * 24 * 60 * 60 * 1000;
              }
            } catch {
              tokenIsFresh = true;
            }

            if (tokenIsFresh) {
              const deferredAt = new Date(now.getTime() + PUSH_UNREAD_FALLBACK_MINUTES * 60 * 1000).toISOString();
              row.email_eligible_at = deferredAt;
              pushDeferredEmail = true;
              stats.emailDeferredAfterPush += 1;
              await supabase
                .from("notification_outbox")
                .update({
                  push_status: pushStatus,
                  push_sent_count: sent,
                  push_attempted_at: nowIso,
                  email_status: "pending",
                  email_eligible_at: deferredAt,
                  updated_at: nowIso,
                })
                .eq("id", row.id);
              if (!skipGraceWindow) continue;
            } else {
              await supabase
                .from("notification_outbox")
                .update({
                  push_status: pushStatus,
                  push_sent_count: sent,
                  push_attempted_at: nowIso,
                  email_status: "pending",
                  updated_at: nowIso,
                })
                .eq("id", row.id);
            }
          } else {
            pushStatus = total === 0 ? "no_subscription" : "failed";
            if (total === 0) stats.pushNoSub += 1;
            else stats.pushFailed += 1;
            await supabase
              .from("notification_outbox")
              .update({
                push_status: pushStatus,
                push_sent_count: 0,
                push_attempted_at: nowIso,
                updated_at: nowIso,
              })
              .eq("id", row.id);
          }
        } catch (err) {
          pushStatus = "failed";
          stats.pushFailed += 1;
          await supabase
            .from("notification_outbox")
            .update({
              push_status: "failed",
              push_attempted_at: nowIso,
              last_error: String(err instanceof Error ? err.message : err).slice(0, 500),
              updated_at: nowIso,
            })
            .eq("id", row.id);
        }
      }
    }

    // PHASE 2: EMAIL FALLBACK
    // Runs immediately for offline users when push did not deliver (or token is stale),
    // and after the 5-min unread check when a fresh push was sent.
    if (emailStatus !== "pending") continue;

    const eligibleAt = row.email_eligible_at ? new Date(row.email_eligible_at) : now;
    const isRecentlyActiveInChat = Boolean(
      participant?.last_read_at &&
      now.getTime() - new Date(participant.last_read_at).getTime() <= ACTIVE_CHAT_WINDOW_MINUTES * 60 * 1000,
    );
    const shouldWaitForGrace = !skipGraceWindow && eligibleAt > now && (pushDeferredEmail || isRecentlyActiveInChat);
    if (shouldWaitForGrace) {
      continue;
    }

    // Check read-in-app state
    const readInApp = Boolean(notif.read_at) ||
      (participant?.last_read_at && notif.created_at && new Date(participant.last_read_at) >= new Date(notif.created_at));
    if (readInApp) {
      await supabase
        .from("notification_outbox")
        .update({ email_status: "suppressed_read_in_app", email_processed_at: nowIso, updated_at: nowIso })
        .eq("id", row.id);
      stats.emailSuppressedRead += 1;
      continue;
    }

    if (!prefs.emailEnabled) {
      await supabase
        .from("notification_outbox")
        .update({ email_status: "disabled", email_processed_at: nowIso, updated_at: nowIso })
        .eq("id", row.id);
      stats.emailSuppressedPref += 1;
      continue;
    }

    // Resolve recipient email
    const { data: userData } = await supabase.auth.admin.getUserById(row.user_id);
    const recipientEmail = userData?.user?.email?.trim()?.toLowerCase();
    if (!recipientEmail) {
      await supabase
        .from("notification_outbox")
        .update({ email_status: "failed", last_error: "missing recipient email", email_processed_at: nowIso, updated_at: nowIso })
        .eq("id", row.id);
      continue;
    }

    // Check suppression list
    const { data: suppressed } = await supabase
      .from("suppressed_emails")
      .select("id")
      .eq("email", recipientEmail)
      .maybeSingle();
    if (suppressed) {
      await supabase
        .from("notification_outbox")
        .update({ email_status: "suppressed_unsubscribed", email_processed_at: nowIso, updated_at: nowIso })
        .eq("id", row.id);
      stats.emailSuppressedUnsub += 1;
      continue;
    }

    // Throttle check
    const { key: throttleKey, windowMinutes } = throttleSpecForNotification(notif);
    const { data: allowed, error: throttleErr } = await supabase.rpc("claim_notification_email_window", {
      p_user_id: row.user_id,
      p_throttle_key: throttleKey,
      p_window_minutes: windowMinutes,
    });
    if (throttleErr || allowed !== true) {
      await supabase
        .from("notification_outbox")
        .update({ email_status: "suppressed_throttled", email_processed_at: nowIso, updated_at: nowIso })
        .eq("id", row.id);
      stats.emailSuppressedThrottled += 1;
      continue;
    }

    // Build unsubscribe token + email payload
    const unsubToken = await getOrCreateUnsubscribeToken(supabase, recipientEmail);
    const unsubscribeUrl = unsubToken && supabaseUrl
      ? `${supabaseUrl.replace(/\/$/, "")}/functions/v1/handle-email-unsubscribe?token=${unsubToken}`
      : null;

    const ctaUrl = notificationLink(notif);
    const footerNote = row.notification_type === "message"
      ? "Further messages in this chat are grouped for 15 minutes so you get one email, not one per message."
      : "";
    const html = buildNotificationEmailHtml({
      type: row.notification_type,
      title: notif.title,
      body: notif.body || "",
      ctaUrl,
      ctaLabel: row.conversation_id ? "Open chat" : "View in Ether",
      unsubscribeUrl,
      footerNote,
    });
    const text = [
      notif.title,
      notif.body || "",
      `Open: ${ctaUrl}`,
      unsubscribeUrl ? `Unsubscribe: ${unsubscribeUrl}` : "",
    ].filter(Boolean).join("\n\n");

    const messageKey = `notif-${notif.id}`;
    const payload = {
      message_id: messageKey,
      to: recipientEmail,
      subject: notif.title,
      html,
      text,
      purpose: "transactional",
      label: `notif-${row.notification_type}`,
      idempotency_key: messageKey,
      unsubscribe_token: unsubToken || undefined,
      headers: unsubscribeUrl
        ? {
            "List-Unsubscribe": `<${unsubscribeUrl}>`,
            "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
          }
        : undefined,
      queued_at: nowIso,
    };

    try {
      await enqueueEmail(payload);
      await supabase
        .from("notification_outbox")
        .update({
          email_status: "enqueued",
          email_message_id: messageKey,
          email_processed_at: nowIso,
          updated_at: nowIso,
        })
        .eq("id", row.id);
      stats.emailEnqueued += 1;
    } catch (err) {
      await supabase
        .from("notification_outbox")
        .update({
          email_status: "failed",
          last_error: String(err instanceof Error ? err.message : err).slice(0, 500),
          email_processed_at: nowIso,
          updated_at: nowIso,
        })
        .eq("id", row.id);
    }
  }

  if (stats.emailEnqueued > 0 && typeof flushEmailQueue === "function") {
    try {
      await flushEmailQueue();
    } catch (err) {
      console.error("Inline email queue flush failed", err);
    }
  }

  return stats;
}
