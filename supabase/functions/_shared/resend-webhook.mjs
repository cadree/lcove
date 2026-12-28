// Resend signs webhooks with Svix. Unsigned requests are ignored.

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return mismatch === 0;
}

async function verifySvix(secret, id, timestamp, body, signature) {
  if (!id || !timestamp || !signature) return false;
  const age = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (!Number.isFinite(age) || age > 60 * 5) return false;
  try {
    const raw = secret.startsWith("whsec_") ? secret.slice("whsec_".length) : secret;
    const keyBytes = Uint8Array.from(atob(raw), (char) => char.charCodeAt(0));
    const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const signed = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(id + "." + timestamp + "." + body));
    const expected = btoa(String.fromCharCode(...new Uint8Array(signed)));
    return signature.split(" ").some((part) => {
      const value = part.startsWith("v1,") ? part.slice(3) : part;
      return timingSafeEqual(value, expected);
    });
  } catch {
    return false;
  }
}

function isEtherSender(from) {
  if (typeof from !== "string") return false;
  const match = from.trim().match(/<([^<>]+)>$/);
  const address = (match ? match[1] : from.trim()).toLowerCase();
  const at = address.lastIndexOf("@");
  if (at < 1) return false;
  const domain = address.slice(at + 1);
  return domain === "etherbylcove.com" || domain.endsWith(".etherbylcove.com");
}

function recipientAddress(value) {
  if (typeof value !== "string") return null;
  const match = value.trim().match(/<([^<>]+)>$/);
  const address = (match ? match[1] : value.trim()).toLowerCase();
  return address.includes("@") ? address : null;
}

export async function handleResendWebhook(req, { secret, admin }) {
  if (req.method !== "POST") return new Response("ok");
  if (!secret) return json({ error: "RESEND_WEBHOOK_SECRET is not set" }, 503);

  const body = await req.text();
  const id = req.headers.get("svix-id") || "";
  const timestamp = req.headers.get("svix-timestamp") || "";
  const signature = req.headers.get("svix-signature") || "";
  if (!(await verifySvix(secret, id, timestamp, body, signature))) {
    return json({ error: "invalid signature" }, 401);
  }

  let payload;
  try {
    payload = JSON.parse(body);
  } catch {
    return json({ error: "invalid payload" }, 400);
  }
  if (!payload || typeof payload !== "object") return json({ error: "invalid payload" }, 400);

  const emailId = payload.data?.email_id;
  const kind = payload.type === "email.delivered"
    ? "delivered"
    : payload.type === "email.opened"
      ? "open"
      : payload.type === "email.clicked"
        ? "click"
        : payload.type === "email.bounced" || payload.type === "email.complained"
          ? "bounce"
          : null;

  if (!emailId || !kind) return json({ ignored: true });

  const permanentBounce = payload.type === "email.bounced"
    && String(payload.data?.bounce?.type || "").toLowerCase() === "permanent";
  const complaint = payload.type === "email.complained";
  const db = admin();

  if ((permanentBounce || complaint) && isEtherSender(payload.data?.from)) {
    const to = Array.isArray(payload.data?.to) ? payload.data.to : [payload.data?.to];
    const recipients = [...new Set(to.map(recipientAddress).filter(Boolean))];
    if (!recipients.length) return json({ error: "missing recipient" }, 400);
    const { error } = await db.rpc("record_resend_suppression", {
      p_event_id: id,
      p_event_type: payload.type,
      p_email_id: emailId,
      p_recipients: recipients,
    });
    if (error) {
      console.error("Resend suppression failed", error.code || "unknown");
      return json({ error: "Could not record email suppression" }, 500);
    }
  }

  const { data, error } = await db.rpc("record_notification_engagement", {
    p_token: emailId,
    p_kind: kind,
  });
  if (error) return json({ error: error.message }, 500);
  return json(data ?? { ok: true });
}
