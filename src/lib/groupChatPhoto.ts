const MARKER = "/storage/v1/object/public/media/";
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

export function newGroupPhotoPath(conversationId: string, fileId: string = crypto.randomUUID()): string {
  return "group-photos/" + conversationId + "/" + fileId + ".jpg";
}

/** Storage path of a photo this feature uploaded for this conversation; null for any other URL. */
export function groupPhotoPath(url: string | null | undefined, conversationId: string): string | null {
  if (!url) return null;
  const at = url.indexOf(MARKER);
  if (at < 0) return null;
  const path = url.slice(at + MARKER.length);
  const parts = path.split("/");
  if (parts.length !== 3 || parts[0] !== "group-photos" || parts[1] !== conversationId) return null;
  return new RegExp("^" + UUID + "[.]jpg$").test(parts[2]) ? path : null;
}
