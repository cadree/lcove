// Pure helpers for listening parties, shared by edge functions and tests.

/**
 * Lifetime of a guest's signed song URL: long enough to play the song through
 * (plus slack for pauses), never past the party's close, never over an hour.
 * A signed URL can be saved while it lives, so it is kept short on purpose.
 */
export function partyUrlTtlSeconds(durationSeconds, expiresAt, now = Date.now()) {
  const left = Math.floor((Date.parse(expiresAt) - now) / 1000);
  if (!Number.isFinite(left) || left <= 0) return 0;
  const song = Number.isFinite(durationSeconds) && durationSeconds > 0 ? durationSeconds : 1800;
  const wanted = Math.min(3600, Math.max(120, Math.ceil(song) + 600));
  return Math.max(30, Math.min(wanted, left));
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SITE = "https://etherbylcove.com";

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

/** "Sat, Nov 28, 9:00 PM EST" in the host's zone (UTC if the zone is unknown). */
export function formatPartyTime(startsAt, zone) {
  const when = new Date(startsAt);
  if (Number.isNaN(when.getTime())) return "";
  const opts = { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" };
  try {
    return new Intl.DateTimeFormat("en-US", { ...opts, timeZone: zone || "UTC" }).format(when);
  } catch {
    return new Intl.DateTimeFormat("en-US", { ...opts, timeZone: "UTC" }).format(when);
  }
}

const clip = (s, n) => (String(s ?? "").length > n ? `${String(s).slice(0, n - 1)}…` : String(s ?? ""));

/** Invite to a scheduled party: in-app row, push, and email copy. */
export function partyInviteMessages({ partyId, hostName, title, startsAt, startsTz, site = SITE }) {
  const host = clip(hostName || "An artist", 80);
  const name = clip(title, 120);
  const when = formatPartyTime(startsAt, startsTz);
  const url = `/party/${partyId}`;
  const link = `${site}${url}`;
  const line = `${host} invited you to a listening party for ${name}${when ? `, starting ${when}` : ""}.`;
  return {
    inApp: { type: "listening_party", title: "Listening party invite", body: line, data: { party_id: partyId, url, starts_at: startsAt } },
    push: { title: `${host} invited you to a listening party`, body: when ? `${name} starts ${when}. Tap to join.` : `${name}. Tap to join.`, url, notification_type: "message", data: { party_id: partyId, url } },
    email: {
      subject: `${host} invited you to a listening party`,
      text: `${line}\n\nOpen Ether a few minutes early so everyone starts together. The full songs play only during the party.\n\nJoin: ${link}`,
      html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;color:#1d1a22">`
        + `<p style="font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:#8a7f8f">Listening party</p>`
        + `<h1 style="font-size:24px;margin:4px 0 12px">${escapeHtml(name)}</h1>`
        + `<p style="font-size:15px;line-height:1.5">${escapeHtml(host)} invited you to listen together${when ? `, starting <strong>${escapeHtml(when)}</strong>` : ""}.</p>`
        + `<p style="font-size:15px;line-height:1.5">Open Ether a few minutes early so everyone starts together. The full songs play only during the party.</p>`
        + `<p><a href="${escapeHtml(link)}" style="display:inline-block;background:#ff9fc8;color:#1d1a22;padding:12px 20px;border-radius:999px;text-decoration:none;font-weight:bold">Join the party</a></p>`
        + `</div>`,
    },
  };
}

/** Start-time reminder: in-app row and push. */
export function partyReminderMessages({ partyId, hostName, title }) {
  const host = clip(hostName || "An artist", 80);
  const name = clip(title, 120);
  const url = `/party/${partyId}`;
  return {
    inApp: { type: "listening_party", title: "Listening party starting", body: `${host}'s listening party for ${name} is starting now.`, data: { party_id: partyId, url } },
    push: { title: "Listening party starting now", body: `${host}: ${name}. Tap to join in sync.`, url, notification_type: "event_reminder", data: { party_id: partyId, url } },
  };
}
