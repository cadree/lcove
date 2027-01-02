/**
 * Client crash reports: what the app sends, what the server accepts, and how
 * reports are grouped. The app imports isNoise, scrub and LIMITS from here so
 * both sides agree. The report-client-error function does the rest.
 */

export const LIMITS = Object.freeze({
  body: 16384,
  message: 500,
  stack: 3000,
  route: 120,
  version: 40,
});

const PLATFORMS = new Set(["web", "ios", "android"]);
const SOURCES = new Set(["error", "unhandledrejection", "react"]);
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const UUID_ONLY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VERSION = /^[\w.+() -]{1,40}$/;

const NOISE_MESSAGE =
  /^(?:\w*Error: )?(script error\.?|load failed|failed to fetch|networkerror when attempting to fetch resource\.?|network request failed|the operation was aborted\.?|the user aborted a request\.?|cancell?ed)$/i;

/** Remove emails, tokens and JWTs from text, then cut it to max characters. */
export function scrub(text, max) {
  return String(text ?? "")
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email]")
    .replace(/([?&#](?:access_token|refresh_token|token|code|apikey|key|secret|password)=)[^&\s)'"]+/gi, "$1[redacted]")
    .replace(/\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}/g, "[jwt]")
    .slice(0, max);
}

/** Errors that are not app bugs: layout-observer chatter, browser extensions, plain network drops. */
export function isNoise({ message, stack, filename }) {
  const text = String(message ?? "").trim();
  if (/ResizeObserver loop/i.test(text)) return true;
  if (NOISE_MESSAGE.test(text)) return true;
  if (/^AbortError\b/.test(text) || /signal is aborted without reason/i.test(text)) return true;
  const where = String(filename ?? "") + "\n" + String(stack ?? "");
  return /(?:chrome|moz|safari|safari-web)-extension:\/\//i.test(where);
}

/** /event/123e4567-... becomes /event/:id, so one bug on many pages is one group. */
export function normalizeRoute(path) {
  const clean = String(path ?? "/").split(/[?#]/)[0] || "/";
  const parts = clean.split("/").map((part) =>
    part && (UUID_ONLY.test(part) || /^\d+$/.test(part) || (part.length >= 20 && /\d/.test(part))) ? ":id" : part,
  );
  return parts.join("/").slice(0, LIMITS.route) || "/";
}

/** File name of the first stack frame, without origin, hash, line or column. */
export function topFrame(stack) {
  for (const line of String(stack ?? "").split("\n")) {
    const match = line.match(/(?:https?|capacitor|file):\/\/[^\s)]+/);
    if (!match) continue;
    const file = match[0].split("?")[0].replace(/:\d+(?::\d+)?$/, "").split("/").pop() ?? "";
    const base = file.replace(/-[\w-]{6,10}(\.m?js)$/, "$1");
    if (base) return base;
  }
  return "no-frame";
}

function normalizeMessage(message) {
  return scrub(message, LIMITS.message)
    .replace(UUID, ":uuid")
    .replace(/\b[0-9a-f]{12,}\b/gi, ":hex")
    .replace(/\d+/g, "#")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
}

/** Same bug, same fingerprint: normalized message + top frame file + normalized route. */
export async function fingerprintOf({ message, stack, route }) {
  const key = normalizeMessage(message) + "|" + topFrame(stack) + "|" + normalizeRoute(route);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("").slice(0, 16);
}

/** Validate and clean an untrusted body. Returns null when it is not a usable report. */
export async function buildReport(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const message = scrub(raw.message, LIMITS.message).trim();
  if (!message) return null;
  const stack = scrub(raw.stack, LIMITS.stack);
  const route = normalizeRoute(typeof raw.route === "string" ? raw.route : "/");
  const version = typeof raw.app_version === "string" && VERSION.test(raw.app_version) ? raw.app_version : "unknown";
  return {
    fingerprint: await fingerprintOf({ message, stack, route }),
    message,
    stack,
    route,
    source: SOURCES.has(raw.source) ? raw.source : "error",
    app_version: version,
    platform: PLATFORMS.has(raw.platform) ? raw.platform : "web",
    user_id: typeof raw.user_id === "string" && UUID_ONLY.test(raw.user_id) ? raw.user_id.toLowerCase() : null,
  };
}

/** The JSON the alert routine receives. */
export function alertBody(reason, group) {
  const first = group.message.split("\n")[0];
  return {
    event: "ether_crash_alert",
    reason,
    summary:
      first +
      " | " +
      group.route +
      " | " +
      group.event_count +
      " report" +
      (group.event_count === 1 ? "" : "s") +
      ", " +
      group.distinct_users +
      " signed-in user" +
      (group.distinct_users === 1 ? "" : "s"),
    fingerprint: group.fingerprint,
    message: group.message,
    stack_snippet: group.stack_snippet,
    route: group.route,
    app_versions: group.app_versions,
    platforms: group.platforms,
    count: group.event_count,
    distinct_users: group.distinct_users,
    first_seen: group.first_seen,
    last_seen: group.last_seen,
  };
}
