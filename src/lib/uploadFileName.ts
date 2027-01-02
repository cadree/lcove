/** Storage-safe name for a picked file: ASCII letters, digits, dot, dash, underscore. */
export function uploadFileName(name: string, fallback = "file"): string {
  const dot = name.lastIndexOf(".");
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8) : "";
  const base = (dot > 0 ? name.slice(0, dot) : name)
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || fallback;
  return ext ? `${base}.${ext}` : base;
}
