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
