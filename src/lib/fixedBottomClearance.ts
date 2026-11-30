/**
 * Keep a control (e.g. the home composer action row) clear of the fixed
 * tab bar. If the control is fully below the fold, leave scroll alone so
 * a short screen does not jump past the feed header.
 */
export const TAB_BAR_CLEARANCE_PAD_PX = 8;

export function clearanceScrollDelta(
  elementTop: number,
  elementBottom: number,
  viewportHeight: number,
  reservedBottom: number,
  padding = TAB_BAR_CLEARANCE_PAD_PX,
): number {
  if (elementTop >= viewportHeight) return 0;
  const limit = viewportHeight - Math.max(0, reservedBottom) - padding;
  if (elementBottom <= limit) return 0;
  return elementBottom - limit;
}

export function reservedBottomPx(
  nav: { getBoundingClientRect(): { height: number } } | null,
): number {
  return nav ? nav.getBoundingClientRect().height : 0;
}

export function scrollClearOfFixedBottom(
  element: HTMLElement | null,
  opts?: {
    nav?: { getBoundingClientRect(): { height: number } } | null;
    viewportHeight?: number;
    scrollToY?: (top: number) => void;
    currentScrollY?: number;
  },
): number {
  if (!element) return 0;
  const nav =
    opts?.nav !== undefined
      ? opts.nav
      : typeof document === "undefined"
        ? null
        : document.querySelector<HTMLElement>("nav.tab-bar");
  const viewportHeight = opts?.viewportHeight ?? (typeof window === "undefined" ? 0 : window.innerHeight);
  const rect = element.getBoundingClientRect();
  const delta = clearanceScrollDelta(rect.top, rect.bottom, viewportHeight, reservedBottomPx(nav));
  if (delta <= 0) return 0;
  const currentY = opts?.currentScrollY ?? (typeof window === "undefined" ? 0 : window.scrollY);
  const nextY = currentY + delta;
  if (opts?.scrollToY) {
    opts.scrollToY(nextY);
  } else {
    // Instant: html uses scroll-behavior: smooth, and repeating a smooth
    // jump from a layout loop would overshoot the tab bar clearance.
    const root = document.documentElement;
    const prev = root.style.scrollBehavior;
    root.style.scrollBehavior = "auto";
    window.scrollTo(window.scrollX, nextY);
    root.style.scrollBehavior = prev;
  }
  return delta;
}
