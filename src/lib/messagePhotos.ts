/**
 * Several photos in one chat message: what the picker keeps, how uploads
 * that partly fail are reported, which photos a loaded message carries,
 * and how the bubble lays them out. The database caps a message at 10
 * photos and keeps media_url as the first one, for older app builds.
 */

export const MAX_MESSAGE_PHOTOS = 10;
/** Tiles shown in the bubble; the last one says how many more there are. */
export const GRID_TILES = 4;

type PickedFile = { type: string };

export type Attachment<F extends PickedFile> =
  | { kind: "none" }
  | { kind: "photos"; files: F[] }
  | { kind: "single"; file: F; mediaType: "video" | "audio" };

const VIDEO_EXTENSIONS = /\.(mov|mp4|m4v|webm|3gp|qt)$/i;
const AUDIO_EXTENSIONS = /\.(m4a|mp3|wav|aac|flac|ogg)$/i;

export function mediaKind(file: PickedFile & { name?: string }): "image" | "video" | "audio" {
  if (file.type.startsWith("video/")) return "video";
  if (file.type.startsWith("audio/")) return "audio";
  // Some pickers hand over a file with no type. Go by the extension then,
  // so a video is not treated as a photo.
  if (!file.type && file.name) {
    if (VIDEO_EXTENSIONS.test(file.name)) return "video";
    if (AUDIO_EXTENSIONS.test(file.name)) return "audio";
  }
  return "image";
}

/**
 * The composer's attachment after a pick. Photos add up to the cap. A video
 * or voice file goes on its own and replaces what was there. A pick that
 * mixes photos with video or audio keeps only the photos.
 */
export function planAttachment<F extends PickedFile>(
  current: Attachment<F>,
  picked: readonly F[],
): { next: Attachment<F>; notice: string | null } {
  if (!picked.length) return { next: current, notice: null };
  const photos = picked.filter((file) => mediaKind(file) === "image");
  const others = picked.filter((file) => mediaKind(file) !== "image");
  if (!photos.length) {
    const file = others[0];
    const notice = others.length > 1 ? "Videos and voice files go one at a time. Kept the first." : null;
    return { next: { kind: "single", file, mediaType: mediaKind(file) as "video" | "audio" }, notice };
  }
  const kept = current.kind === "photos" ? current.files : [];
  const room = MAX_MESSAGE_PHOTOS - kept.length;
  const added = photos.slice(0, Math.max(room, 0));
  const notes: string[] = [];
  if (photos.length > added.length) notes.push(`Up to ${MAX_MESSAGE_PHOTOS} photos per message.`);
  if (others.length) notes.push("Videos and voice files go in their own message.");
  return { next: { kind: "photos", files: [...kept, ...added] }, notice: notes.length ? notes.join(" ") : null };
}

export function removePhoto<F extends PickedFile>(current: Attachment<F>, index: number): Attachment<F> {
  if (current.kind !== "photos") return current;
  const files = current.files.filter((_, i) => i !== index);
  return files.length ? { kind: "photos", files } : { kind: "none" };
}

/** Uploaded URLs in the order picked, and the files that did not make it. */
export function settleUploads<F>(files: readonly F[], results: readonly PromiseSettledResult<string>[]) {
  const urls: string[] = [];
  const failed: F[] = [];
  results.forEach((result, i) => {
    if (result.status === "fulfilled") urls.push(result.value);
    else failed.push(files[i]);
  });
  return { urls, failed };
}

export function uploadFailureNotice(failed: number, total: number): string | null {
  if (!failed) return null;
  if (failed === total) return total === 1 ? "The photo did not upload. Try again." : "The photos did not upload. Try again.";
  return `${failed} of ${total} photos did not upload. They are still in the composer to try again.`;
}

/** Every photo a loaded message carries, in order. */
export function messagePhotos(message: { media_url: string | null; media_type: string | null; media_urls?: string[] | null }): string[] {
  if (message.media_urls?.length) return message.media_urls;
  return message.media_type === "image" && message.media_url ? [message.media_url] : [];
}

/** Grid tiles for a bubble: up to four photos, the fourth showing "+N". */
export function photoGrid(urls: readonly string[]) {
  const tiles = urls.slice(0, GRID_TILES).map((url, index) => ({ url, index }));
  return { tiles, more: Math.max(urls.length - GRID_TILES, 0), columns: urls.length === 1 ? 1 : 2 };
}
