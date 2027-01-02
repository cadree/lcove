/**
 * The home composer Link control must open the YouTube/Vimeo field and
 * move focus into it. Expanding the composer alone is a no-op when the
 * field is already visible (textarea focused, or a photo/video attached).
 */
export function openComposerLinkField(
  input: { focus(): void; scrollIntoView(arg?: ScrollIntoViewOptions): void } | null,
): boolean {
  if (!input) return false;
  input.focus();
  input.scrollIntoView({ block: "center", behavior: "smooth" });
  return true;
}
