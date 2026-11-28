/** The song sheet keeps the row it opened with; show the freshest copy so hide/show flips right away. */
export function sheetTrack<T extends { id: string }>(opened: T | null, tracks: readonly T[]): T | null {
  if (!opened) return null;
  return tracks.find((t) => t.id === opened.id) ?? opened;
}

/** Confirmation text before an owner deletes a hosted song. */
export function deleteTrackPrompt(title: string): string {
  const name = title.trim() || "this song";
  return `Delete "${name}"? The song and its audio file are removed from Ether. This cannot be undone.`;
}
