/**
 * SHA-256 of uploaded bytes, used only to block re-upload of a file that
 * was already taken down. This is not a general copyright detector.
 */

export const TAKEN_DOWN_MEDIA_MESSAGE =
  "This file was already removed for a policy violation.";

export async function sha256Hex(data: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function blobSha256Hex(blob: Blob): Promise<string> {
  return sha256Hex(await blob.arrayBuffer());
}

/** Missing RPC or table (migration not applied yet) is not a hard failure. */
export function isMissingMediaHashRoutine(error: { message?: string; code?: string } | null | undefined): boolean {
  const text = `${error?.code ?? ""} ${error?.message ?? ""}`.toLowerCase();
  return (
    text.includes("does not exist") ||
    text.includes("could not find the function") ||
    text.includes("schema cache") ||
    text.includes("42p01") ||
    text.includes("42883")
  );
}
