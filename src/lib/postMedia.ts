/**
 * Photos and videos of one post, in order. posts.media_items holds the list
 * (20261130140000). media_url, media_type and thumbnail_url always mirror the
 * first item. A post with no list is a legacy single-media post and renders
 * exactly as it always has: centered, filling the frame.
 */

export type MediaFit = "cover" | "contain";
export type PostMediaType = "photo" | "video";

export interface PostMediaItem {
  url: string;
  type: PostMediaType;
  thumbnail_url?: string | null;
  /** Horizontal focus point, 0 (left) to 100 (right). */
  focus_x: number;
  /** Vertical focus point, 0 (top) to 100 (bottom). */
  focus_y: number;
  /** cover fills the frame and crops; contain shows the whole picture. */
  fit: MediaFit;
}

export interface PostMediaSource {
  media_url?: string | null;
  media_type?: string | null;
  thumbnail_url?: string | null;
  media_items?: unknown;
}

export const MAX_POST_MEDIA = 10;
export const CENTER = 50;

export const TOO_MANY_MEDIA_MESSAGE = `A post can hold up to ${MAX_POST_MEDIA} photos and videos.`;

export function clampFocus(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return CENTER;
  return Math.round(Math.min(100, Math.max(0, value)) * 10) / 10;
}

function httpsUrl(value: unknown): value is string {
  return typeof value === "string" && value.startsWith("https://") && value.length <= 2048;
}

function normalizeItem(raw: unknown): PostMediaItem | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const item = raw as Record<string, unknown>;
  if (!httpsUrl(item.url)) return null;
  if (item.type !== "photo" && item.type !== "video") return null;
  return {
    url: item.url,
    type: item.type,
    thumbnail_url: httpsUrl(item.thumbnail_url) ? item.thumbnail_url : null,
    focus_x: clampFocus(item.focus_x),
    focus_y: clampFocus(item.focus_y),
    fit: item.fit === "contain" ? "contain" : "cover",
  };
}

/** The stored list, or null when the post has none or it is unreadable. */
export function storedMediaItems(raw: unknown): PostMediaItem[] | null {
  if (!Array.isArray(raw)) return null;
  const items = raw.map(normalizeItem).filter((item): item is PostMediaItem => item !== null).slice(0, MAX_POST_MEDIA);
  return items.length ? items : null;
}

/** Every photo and video of a post, in order. Legacy posts give one item. */
export function postMediaItems(post: PostMediaSource): PostMediaItem[] {
  const stored = storedMediaItems(post.media_items);
  if (stored) return stored;
  if (!post.media_url || post.media_type === "text") return [];
  const type: PostMediaType = post.media_type === "video" ? "video" : "photo";
  return [{
    url: post.media_url,
    type,
    thumbnail_url: type === "video" ? post.thumbnail_url ?? null : null,
    focus_x: CENTER,
    focus_y: CENTER,
    fit: "cover",
  }];
}

/** True when the post carries its own list (several items, or a moved focus or fit). */
export function hasStoredLayout(post: PostMediaSource): boolean {
  return storedMediaItems(post.media_items) !== null;
}

export function isDefaultLayout(item: Pick<PostMediaItem, "focus_x" | "focus_y" | "fit">): boolean {
  return item.fit === "cover" && item.focus_x === CENTER && item.focus_y === CENTER;
}

/** Move one entry. Out-of-range indexes leave the list as it was. */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list];
  if (from < 0 || from >= list.length || to < 0 || to >= list.length || from === to) return next;
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Index of the slot under the finger: the box it is in, else the nearest center. */
export function indexAtPoint(boxes: readonly Box[], x: number, y: number): number {
  if (!boxes.length) return -1;
  let best = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  boxes.forEach((box, index) => {
    if (x >= box.left && x <= box.left + box.width && y >= box.top && y <= box.top + box.height) {
      best = index;
      bestDistance = -1;
      return;
    }
    if (bestDistance < 0) return;
    const dx = x - (box.left + box.width / 2);
    const dy = y - (box.top + box.height / 2);
    const distance = dx * dx + dy * dy;
    if (distance < bestDistance) {
      best = index;
      bestDistance = distance;
    }
  });
  return best;
}

/** Focus point for a touch on the whole picture, as percentages. */
export function focusFromPoint(box: Box, x: number, y: number): { focus_x: number; focus_y: number } {
  if (box.width <= 0 || box.height <= 0) return { focus_x: CENTER, focus_y: CENTER };
  return {
    focus_x: clampFocus(((x - box.left) / box.width) * 100),
    focus_y: clampFocus(((y - box.top) / box.height) * 100),
  };
}

export function objectPosition(item: Pick<PostMediaItem, "focus_x" | "focus_y">): string {
  return `${clampFocus(item.focus_x)}% ${clampFocus(item.focus_y)}%`;
}

/** Tailwind object-fit class for one item. */
export function mediaFitClass(item: Pick<PostMediaItem, "fit">): string {
  return item.fit === "contain" ? "object-contain" : "object-cover";
}

/**
 * Inline focus point for one item. A picture shown whole stays centered, so a
 * focus left over from Fill does not push it against one edge.
 */
export function mediaFitStyle(item: Pick<PostMediaItem, "fit" | "focus_x" | "focus_y">): { objectPosition: string } {
  return { objectPosition: item.fit === "contain" ? "50% 50%" : objectPosition(item) };
}

/** media_url, media_type and thumbnail_url follow the first item. */
export function leadColumns(items: readonly PostMediaItem[]): {
  media_url: string | null;
  media_type: PostMediaType | "text";
  thumbnail_url: string | null;
} {
  const first = items[0];
  if (!first) return { media_url: null, media_type: "text", thumbnail_url: null };
  return {
    media_url: first.url,
    media_type: first.type,
    thumbnail_url: first.type === "video" ? first.thumbnail_url ?? null : null,
  };
}

/** The value to store in media_items. A single centered, filled item stays a legacy row. */
export function mediaItemsColumn(items: readonly PostMediaItem[]): PostMediaItem[] | null {
  if (!items.length) return null;
  if (items.length === 1 && isDefaultLayout(items[0])) return null;
  return items.slice(0, MAX_POST_MEDIA).map((item) => ({
    url: item.url,
    type: item.type,
    thumbnail_url: item.type === "video" ? item.thumbnail_url ?? null : null,
    focus_x: clampFocus(item.focus_x),
    focus_y: clampFocus(item.focus_y),
    fit: item.fit === "contain" ? "contain" : "cover",
  }));
}

/** Row columns for a post's media list: the list plus its mirrored first item. */
export function mediaRowColumns(items: readonly PostMediaItem[]) {
  const lead = leadColumns(items);
  const list = mediaItemsColumn(items);
  return {
    media_url: lead.media_url,
    media_type: lead.media_type,
    ...(lead.thumbnail_url ? { thumbnail_url: lead.thumbnail_url } : {}),
    ...(list ? { media_items: list } : {}),
  };
}

/** A picked file before upload. */
export interface MediaDraft<F = unknown> {
  file: F;
  type: PostMediaType;
  /** Video cover, uploaded right after its video. */
  cover?: F | null;
  focus_x: number;
  focus_y: number;
  fit: MediaFit;
}

/** Files in upload order: each item, then its cover when it has one. */
export function draftUploadFiles<F>(drafts: readonly MediaDraft<F>[]): F[] {
  return drafts.flatMap((draft) => (draft.cover ? [draft.file, draft.cover] : [draft.file]));
}

/** Pair uploaded URLs (from draftUploadFiles order) back with their items. */
export function itemsFromUploads<F>(drafts: readonly MediaDraft<F>[], urls: readonly string[]): PostMediaItem[] {
  const items: PostMediaItem[] = [];
  let cursor = 0;
  for (const draft of drafts) {
    const url = urls[cursor++];
    const cover = draft.cover ? urls[cursor++] : null;
    if (!url) break;
    items.push({
      url,
      type: draft.type,
      thumbnail_url: draft.type === "video" ? cover ?? null : null,
      focus_x: clampFocus(draft.focus_x),
      focus_y: clampFocus(draft.focus_y),
      fit: draft.fit,
    });
  }
  return items;
}

/** Add picked files to a draft list without going past the cap. */
export function appendDrafts<T>(current: readonly T[], picked: readonly T[]): { next: T[]; dropped: number } {
  const room = Math.max(0, MAX_POST_MEDIA - current.length);
  return { next: [...current, ...picked.slice(0, room)], dropped: Math.max(0, picked.length - room) };
}

/** Database errors when media_items does not exist yet on this project. */
export function mediaItemsColumnMissing(error: { message?: string | null } | null | undefined): boolean {
  return Boolean(error && /media_items/.test(error.message ?? ""));
}

export const MULTI_MEDIA_PENDING_MESSAGE =
  "Only the first photo or video was posted. Multi-photo posts are not switched on yet.";

export const MEDIA_EDIT_PENDING_MESSAGE =
  "Reordering and framing are not switched on yet. Your caption was not changed.";
