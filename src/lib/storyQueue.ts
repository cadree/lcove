/**
 * Story people in the order the Stories row shows them: your own first (when
 * you have one), then everyone else the row lists. Next and previous walk this
 * list, so a tap never lands on someone the row hides or skips someone it shows.
 */
export function storyPeopleOrder(ownId: string | null | undefined, ownHasStories: boolean, shownOthers: readonly string[]): string[] {
  const order = ownId && ownHasStories ? [ownId] : [];
  for (const id of shownOthers) if (id !== ownId && !order.includes(id)) order.push(id);
  return order;
}

/** The person after (+1) or before (-1) `current`, or null at either end. */
export function storyPersonStep(order: readonly string[], current: string | null, direction: 1 | -1): string | null {
  if (!current) return null;
  const index = order.indexOf(current);
  if (index < 0) return null;
  return order[index + direction] ?? null;
}

/** A downward drag that should close the viewer. */
export function isSwipeDownClose(dx: number, dy: number, ms: number): boolean {
  if (dy <= 0 || Math.abs(dy) < Math.abs(dx) * 1.2) return false;
  if (dy >= 120) return true;
  return dy >= 50 && ms > 0 && dy / ms > 0.6;
}
