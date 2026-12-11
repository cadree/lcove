/** Below this the change is Safari's toolbar collapsing, not a keyboard. */
export const MIN_KEYBOARD_PX = 120;

/**
 * Keyboard height in a browser, from the visual viewport. iOS Safari keeps
 * the layout viewport full height and shrinks (and may scroll) the visual one.
 */
export function webKeyboardInset(innerHeight: number, viewportHeight: number, viewportTop: number): number {
  if (![innerHeight, viewportHeight, viewportTop].every(Number.isFinite)) return 0;
  const covered = Math.round(innerHeight - viewportHeight - Math.max(0, viewportTop));
  return covered >= MIN_KEYBOARD_PX ? covered : 0;
}

/**
 * Native iOS can either overlay the WebView or resize it. Use the smaller of
 * the visual viewport and the original window minus the native keyboard,
 * rather than subtracting the keyboard twice from a resized window.
 */
export function nativeKeyboardVisibleHeight(
  visualHeight: number,
  fullHeight: number,
  keyboardHeight: number,
): number {
  if (![visualHeight, fullHeight, keyboardHeight].every(Number.isFinite)) return 0;
  if (keyboardHeight <= 0) return Math.max(0, visualHeight);
  return Math.max(0, Math.min(visualHeight, fullHeight - keyboardHeight));
}

/** True when a focused field sits under the keyboard or above the visible area. */
export function needsReveal(
  rect: { top: number; bottom: number },
  viewportTop: number,
  viewportHeight: number,
  margin = 8,
): boolean {
  return rect.bottom > viewportTop + viewportHeight - margin || rect.top < viewportTop + margin;
}

/** Minimum scroll needed to keep a focused input inside the usable viewport. */
export function revealDelta(
  rect: { top: number; bottom: number },
  viewportTop: number,
  viewportHeight: number,
): number {
  const margin = 20;
  if (!needsReveal(rect, viewportTop, viewportHeight, margin)) return 0;
  const upper = viewportTop + margin;
  const lower = viewportTop + viewportHeight - margin;
  // Keeping the field near its current position avoids throwing the header
  // under the iPhone status bar every time the keyboard opens.
  if (rect.bottom > lower) return Math.ceil(rect.bottom - lower);
  if (rect.top < upper) return Math.floor(rect.top - upper);
  return 0;
}

/**
 * What to keep above the keyboard: the field plus its form's submit button
 * when both fit, so people can see what they type and the button that sends it.
 * Falls back to the field alone when the pair is taller than the visible area.
 */
export function revealTarget(
  field: { top: number; bottom: number },
  submit: { top: number; bottom: number } | null,
  viewportHeight: number,
  margin = 20,
): { top: number; bottom: number } {
  if (!submit || submit.bottom <= field.bottom) return field;
  const pair = { top: Math.min(field.top, submit.top), bottom: Math.max(field.bottom, submit.bottom) };
  return pair.bottom - pair.top <= viewportHeight - margin * 2 ? pair : field;
}

export function isTextEntry(element: Element | null): element is HTMLElement {
  if (!(element instanceof HTMLElement)) return false;
  if (element.isContentEditable) return true;
  if (element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement) return true;
  if (!(element instanceof HTMLInputElement)) return false;
  return !["button", "checkbox", "radio", "range", "color", "file", "submit", "reset", "image", "hidden"].includes(element.type);
}

export type ThreadShellStyle = {
  position?: "fixed";
  top?: number;
  left?: number;
  width?: string;
  height?: number;
  paddingBottom?: number;
};

/**
 * Keep a DM thread inside the visual viewport.
 * iOS often pans visualViewport.offsetTop when a field is focused (especially
 * after a cold open from Messages), which would otherwise leave the header
 * and the latest messages above the visible area. A pan pins the shell to
 * that offset. With no pan, pad for an overlay keyboard, or size the shell
 * to the already-shrunk visible height so the keyboard is not subtracted
 * twice.
 */
export function threadShellStyle(
  offsetTop: number,
  visualHeight: number,
  fullHeight: number,
  keyboardHeight: number,
): ThreadShellStyle {
  const top = Math.max(0, Number.isFinite(offsetTop) ? Math.round(offsetTop) : 0);
  const visible = nativeKeyboardVisibleHeight(visualHeight, fullHeight, keyboardHeight);
  if (top > 0 && visible > 0) {
    return { position: "fixed", top, left: 0, width: "100%", height: visible };
  }
  const pad =
    Number.isFinite(keyboardHeight) && keyboardHeight > 0 ? Math.round(keyboardHeight) : 0;
  if (pad <= 0) return {};
  if (visualHeight <= visible + 1) {
    return visible > 0 ? { height: visible } : {};
  }
  return { paddingBottom: pad };
}

/**
 * When a visual-viewport pan would place the shell past the layout
 * viewport, the document must grow to that extent or overflow:hidden
 * clips the composer.
 */
export function threadFrameExtent(
  offsetTop: number,
  visualHeight: number,
  fullHeight: number,
  keyboardHeight: number,
): number | undefined {
  const top = Math.max(0, Number.isFinite(offsetTop) ? Math.round(offsetTop) : 0);
  const visible = nativeKeyboardVisibleHeight(visualHeight, fullHeight, keyboardHeight);
  const extent = top + visible;
  if (visible > 0 && Number.isFinite(fullHeight) && extent > fullHeight) return extent;
  return undefined;
}
