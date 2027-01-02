/**
 * Human preview for ether-card chat messages. Push, email, SMS, the in-app
 * inbox, and the chat list must use this instead of the raw payload so JSON
 * and IDs never appear on a lock screen or in a notification.
 */
export const ETHER_CARD_PREFIX = "ether-card:";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FALLBACK = "sent you something";

export function containsEtherCard(content) {
  return typeof content === "string" && content.includes(ETHER_CARD_PREFIX);
}

function parseLeadingObject(text) {
  const start = String(text ?? "").indexOf("{");
  if (start < 0) return { value: null, rest: String(text ?? "") };
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (escape) {
        escape = false;
        continue;
      }
      if (ch === "\\") {
        escape = true;
        continue;
      }
      if (ch === "\"") inString = false;
      continue;
    }
    if (ch === "\"") {
      inString = true;
      continue;
    }
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        try {
          return { value: JSON.parse(text.slice(start, i + 1)), rest: text.slice(i + 1) };
        } catch {
          return { value: null, rest: text };
        }
      }
    }
  }
  return { value: null, rest: text };
}

/** A short label only. Never a URL, path, UUID, or JSON. */
export function safeCardTitle(value) {
  const title = String(value ?? "").replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim();
  if (!title) return "";
  if (UUID.test(title)) return "";
  if (title.startsWith("{") || title.startsWith("/") || title.startsWith("ether-card:")) return "";
  if (/^https?:\/\//i.test(title)) return "";
  return title.length > 80 ? title.slice(0, 80) : title;
}

function lineForPayload(payload) {
  if (!payload || typeof payload !== "object") return FALLBACK;
  const kind = payload.kind;
  const title = safeCardTitle(payload.title);
  if (kind === "listen") {
    const isParty = typeof payload.party === "string" && payload.party.length > 0;
    if (isParty) return title ? `invited you to a listening party: ${title}` : "invited you to a listening party";
    return title ? `shared a song: ${title}` : "shared a song";
  }
  if (kind === "post") return title ? `sent a post: ${title}` : "sent a post";
  if (kind === "story") return title ? `shared a story: ${title}` : "shared a story";
  if (kind === "reel") return title ? `shared a reel: ${title}` : "shared a reel";
  if (kind === "project") return title ? `shared a project: ${title}` : "shared a project";
  if (kind === "profile") return title ? `shared a profile: ${title}` : "shared a profile";
  return FALLBACK;
}

/**
 * Human line for an ether-card message, or null if this is not a card.
 * A note written above the card is used when it is itself safe text.
 */
export function etherCardPreview(content) {
  if (!containsEtherCard(content)) return null;
  const idx = content.indexOf(ETHER_CARD_PREFIX);
  const before = content.slice(0, idx).trim();
  const parsed = parseLeadingObject(content.slice(idx + ETHER_CARD_PREFIX.length));
  const after = String(parsed.rest ?? "").trim();
  const note = [before, after].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
  if (note && !note.includes(ETHER_CARD_PREFIX) && !note.startsWith("{")) {
    return note.length > 140 ? note.slice(0, 140) : note;
  }
  return lineForPayload(parsed.value);
}

/** Preview for a stored chat message: card, text, or media. Never the raw card. */
export function messageNoticePreview(message) {
  const card = etherCardPreview(message?.content);
  if (card) return card;
  if (containsEtherCard(message?.content)) return FALLBACK;
  const content = typeof message?.content === "string" ? message.content.replace(/\s+/g, " ").trim() : "";
  if (content) return content.length > 140 ? content.slice(0, 140) : content;
  const media = message?.media_type;
  if (media === "video") return "Sent a video";
  if (media === "image" || media === "photo") return "Sent a photo";
  return "Sent a message";
}
