
export const CHAT_BACKGROUND_BUCKET = "avatars";
export const CHAT_BACKGROUND_FOLDER = "chat-backgrounds";

export type ChatBackgroundPreset = "dusk" | "haze" | "ember" | "tide" | "bloom" | "graphite";

export interface ChatBackgroundPresetDef {
  id: ChatBackgroundPreset;
  label: string;
  /** CSS background for the image layer. */
  css: string;
}

/** Built-in looks, drawn with CSS gradients so nothing extra downloads. */
export const CHAT_BACKGROUND_PRESETS: ChatBackgroundPresetDef[] = [
  {
    id: "dusk",
    label: "Dusk",
    css: "radial-gradient(120% 80% at 15% 0%, #ff9fc8 0%, rgba(255,159,200,0) 55%), radial-gradient(90% 70% at 100% 100%, #6d28d9 0%, rgba(109,40,217,0) 60%), linear-gradient(160deg, #2a1533 0%, #0b0a12 100%)",
  },
  {
    id: "haze",
    label: "Haze",
    css: "radial-gradient(100% 70% at 80% 10%, #cbd5e1 0%, rgba(203,213,225,0) 60%), radial-gradient(80% 60% at 0% 90%, #64748b 0%, rgba(100,116,139,0) 60%), linear-gradient(180deg, #1e2230 0%, #0a0b10 100%)",
  },
  {
    id: "ember",
    label: "Ember",
    css: "radial-gradient(110% 70% at 50% 110%, #f59e0b 0%, rgba(245,158,11,0) 60%), radial-gradient(70% 50% at 10% 0%, #b3122f 0%, rgba(179,18,47,0) 60%), linear-gradient(200deg, #1a0d0d 0%, #0a0708 100%)",
  },
  {
    id: "tide",
    label: "Tide",
    css: "radial-gradient(100% 70% at 0% 20%, #2dd4bf 0%, rgba(45,212,191,0) 55%), radial-gradient(90% 70% at 100% 80%, #1d4ed8 0%, rgba(29,78,216,0) 60%), linear-gradient(180deg, #071a24 0%, #050a10 100%)",
  },
  {
    id: "bloom",
    label: "Bloom",
    css: "radial-gradient(90% 60% at 20% 80%, #ffd6e8 0%, rgba(255,214,232,0) 60%), radial-gradient(80% 60% at 90% 10%, #f3d38a 0%, rgba(243,211,138,0) 55%), linear-gradient(180deg, #3a2233 0%, #120c14 100%)",
  },
  {
    id: "graphite",
    label: "Graphite",
    css: "repeating-linear-gradient(135deg, rgba(255,255,255,0.035) 0 2px, rgba(255,255,255,0) 2px 9px), linear-gradient(180deg, #1b1b20 0%, #09090b 100%)",
  },
];

export function presetCss(id: string | null | undefined): string | null {
  return CHAT_BACKGROUND_PRESETS.find((p) => p.id === id)?.css ?? null;
}

export interface ChatBackgroundRow {
  conversation_id: string;
  source_conversation_id: string | null;
  inherited: boolean;
  kind: "preset" | "photo" | "none";
  preset: string | null;
  image_path: string | null;
  dim: number;
  blur: boolean;
  set_by: string | null;
  set_by_name: string | null;
  set_at: string | null;
  can_set: boolean;
  is_subchat: boolean;
  has_own: boolean;
}

export interface ChatBackgroundEvent {
  id: string;
  conversation_id: string;
  actor_id: string;
  action: "set" | "removed" | "inherit";
  created_at: string;
  actor_name?: string | null;
}

export const DEFAULT_DIM = 0.55;
export const MAX_DIM = 0.9;

export function chatBackgroundPath(userId: string, conversationId: string, id: string): string {
  return `${userId}/${CHAT_BACKGROUND_FOLDER}/${conversationId}/${id}.jpg`;
}

export const BACKGROUND_MAX_EDGE = 1600;
export const BACKGROUND_MAX_BYTES = 1_500_000;

/** Target size that fits inside maxEdge, keeping aspect ratio. Never upscales. */
export function fitWithin(width: number, height: number, maxEdge = BACKGROUND_MAX_EDGE) {
  const longest = Math.max(width, height);
  if (longest <= maxEdge || longest === 0) return { width, height };
  const scale = maxEdge / longest;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

async function decode(blob: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if (typeof createImageBitmap === "function") {
    try {
      const bmp = await createImageBitmap(blob, { imageOrientation: "from-image" } as ImageBitmapOptions);
      return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
    } catch {
      // Fall through to <img>.
    }
  }
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("That photo could not be read"));
      el.src = url;
    });
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
}

function canvasBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("That photo could not be prepared"))), "image/jpeg", quality);
  });
}

/** Resize to at most 1600px on the long edge and compress to JPEG under ~1.5 MB. */
export async function prepareChatBackgroundPhoto(file: File): Promise<Blob> {
  let input: Blob = file;
  const { heicToJpeg, isHeicImage } = await import("@/lib/heicImage");
  if (isHeicImage(file.name, file.type)) {
    input = await heicToJpeg(file, file.name || "photo.heic");
  } else if (file.type && !file.type.startsWith("image/")) {
    throw new Error("Pick a photo");
  }
  const decoded = await decode(input);
  try {
    const size = fitWithin(decoded.width, decoded.height);
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("That photo could not be prepared");
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, size.width, size.height);
    ctx.drawImage(decoded.source, 0, 0, size.width, size.height);
    let quality = 0.82;
    let blob = await canvasBlob(canvas, quality);
    while (blob.size > BACKGROUND_MAX_BYTES && quality > 0.45) {
      quality -= 0.12;
      blob = await canvasBlob(canvas, quality);
    }
    return blob;
  } finally {
    decoded.close();
  }
}

export function backgroundEventText(action: ChatBackgroundEvent["action"], actorName: string, isSelf: boolean): string {
  const who = isSelf ? "You" : actorName;
  if (action === "removed") return `${who} removed the chat background`;
  if (action === "inherit") return `${who} switched back to the main chat background`;
  return `${who} changed the chat background`;
}

type Timeline<M, E> = { kind: "message"; at: string; message: M } | { kind: "event"; at: string; event: E };

/** Merge messages and background events in time order. */
export function mergeTimeline<M extends { created_at: string }, E extends { created_at: string }>(
  messages: M[],
  events: E[],
): Timeline<M, E>[] {
  const items: Timeline<M, E>[] = [
    ...messages.map((message) => ({ kind: "message" as const, at: message.created_at, message })),
    ...events.map((event) => ({ kind: "event" as const, at: event.created_at, event })),
  ];
  return items.sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
}
