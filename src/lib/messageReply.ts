import { messagePreview, splitShareMessage } from "./shareCard.ts";

/** The fields a reply preview needs from a loaded message. */
export interface ReplySource {
  id: string;
  sender_id: string;
  content: string | null;
  media_type: string | null;
  media_urls?: string[] | null;
  shared_post_id?: string | null;
  shared_story_id?: string | null;
  shared_profile_id?: string | null;
  shared_invite_id?: string | null;
  profile?: { display_name: string | null } | null;
}

export type ReplyPreview =
  | { kind: "found"; id: string; author: string; text: string }
  | { kind: "missing" };

export const REPLY_SNIPPET_MAX = 120;
export const REPLY_MISSING_TEXT = "Original message unavailable";

function clip(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > REPLY_SNIPPET_MAX ? `${flat.slice(0, REPLY_SNIPPET_MAX - 1).trimEnd()}…` : flat;
}

/** One line that stands for a message: its words, or what it carries. */
export function replySnippet(source: ReplySource): string {
  const shared = splitShareMessage(source.content);
  const note = shared.card || shared.listen ? shared.note : source.content;
  if (note && note.trim()) return clip(note);
  const card = messagePreview(source.content);
  if (card) return card;
  const photos = source.media_urls?.length ?? 0;
  if (photos > 1) return `${photos} photos`;
  if (source.media_type === "image") return "Photo";
  if (source.media_type === "video") return "Video";
  if (source.media_type === "audio") return "Voice message";
  if (source.shared_invite_id) return "Invite";
  if (source.shared_post_id) return "Shared post";
  if (source.shared_story_id) return "Shared story";
  if (source.shared_profile_id) return "Shared profile";
  return "Message";
}

export function replyAuthor(source: ReplySource, viewerId: string | null | undefined): string {
  if (viewerId && source.sender_id === viewerId) return "You";
  return source.profile?.display_name?.trim() || "Member";
}

/**
 * The quoted preview for a reply, resolved only from messages already loaded
 * in this chat. An unsent, deleted or unknown original shows the fallback; we
 * never fetch a message the viewer is not already reading.
 */
export function resolveReply(
  replyToId: string | null | undefined,
  loaded: ReadonlyMap<string, ReplySource>,
  viewerId: string | null | undefined,
): ReplyPreview | null {
  if (!replyToId) return null;
  const source = loaded.get(replyToId);
  if (!source) return { kind: "missing" };
  return { kind: "found", id: source.id, author: replyAuthor(source, viewerId), text: replySnippet(source) };
}

/** Row sent to `messages` on insert. Only set reply_to_id when replying. */
export function messageInsertRow(input: {
  conversationId: string;
  senderId: string;
  content?: string | null;
  mediaUrl?: string | null;
  mediaType?: "image" | "video" | "audio" | null;
  replyToId?: string | null;
  /** Photos in order. Two or more go to media_urls; media_url is always the first. */
  mediaUrls?: readonly string[] | null;
}) {
  const photos = input.mediaUrls?.length ? [...input.mediaUrls] : null;
  return {
    conversation_id: input.conversationId,
    sender_id: input.senderId,
    content: input.content || null,
    media_url: photos ? photos[0] : (input.mediaUrl ?? null),
    media_type: input.mediaType ?? null,
    ...(photos && photos.length > 1 ? { media_urls: photos } : {}),
    ...(input.replyToId ? { reply_to_id: input.replyToId } : {}),
  };
}
