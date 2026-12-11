import { compressOversizedVideo, CompressTimeoutError, StorageLimitError } from "@/lib/compressVideo";
import { heicToJpeg, HeicConversionError, isHeicImage, jpegStorageName } from "@/lib/heicImage";
import { CLIP_TOO_LONG_MESSAGE, decideBySize, fileKind, VIDEO_SPEED_TARGET_BYTES } from "@/lib/storageLimit";

export { HeicConversionError, StorageLimitError };

export interface PrepareStorageOptions {
  signal?: AbortSignal;
}

/**
 * Return the bytes to upload. A file at or under the cap is the same object
 * unless it is a large video that can shrink first. A HEIC or HEIF photo is
 * converted to JPEG first. A video over the cap is compressed. A larger
 * image or other file throws StorageLimitError with a message meant to be
 * shown as-is.
 */
export async function prepareStorageBody(
  body: Blob,
  onProgress?: (ratio: number) => void,
  options: PrepareStorageOptions = {},
): Promise<{ body: Blob; contentType?: string }> {
  const name = body instanceof File ? body.name : "";
  const mime = body.type || "";

  if (isHeicImage(name, mime)) {
    const incoming = decideBySize(body.size, fileKind(name, mime));
    if (incoming.action === "reject") throw new StorageLimitError(incoming.message);
    const jpeg = await heicToJpeg(body, jpegStorageName(name || "photo.heic", mime));
    const outgoing = decideBySize(jpeg.size, "image");
    if (outgoing.action === "reject") throw new StorageLimitError(outgoing.message);
    return { body: jpeg, contentType: "image/jpeg" };
  }

  const kind = fileKind(name, mime);
  const decision = decideBySize(body.size, kind);

  if (decision.action === "keep") return { body };
  if (decision.action === "reject") throw new StorageLimitError(decision.message);

  if (decision.action === "shrink") {
    try {
      const compressed = await compressOversizedVideo(body, onProgress, {
        targetBytes: VIDEO_SPEED_TARGET_BYTES,
        timeoutMs: 90_000,
        signal: options.signal,
      });
      if (compressed.size < body.size * 0.85) {
        return { body: compressed, contentType: "video/mp4" };
      }
    } catch (error) {
      if (error instanceof CompressTimeoutError && options.signal?.aborted) throw error;
      console.error("Optional video shrink failed; uploading the original", error);
    }
    return { body };
  }

  try {
    const compressed = await compressOversizedVideo(body, onProgress, { signal: options.signal });
    return { body: compressed, contentType: "video/mp4" };
  } catch (error) {
    if (error instanceof StorageLimitError || error instanceof CompressTimeoutError) throw error;
    console.error("Video compression failed", error);
    throw new StorageLimitError(CLIP_TOO_LONG_MESSAGE);
  }
}
