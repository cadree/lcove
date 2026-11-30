/**
 * Align the web boot mark with the native LaunchScreen wordmark.
 *
 * LaunchScreen.storyboard is a full-window UIImageView with
 * contentMode scaleAspectFill of the 2732×2732 Splash image, whose
 * ETHER ink is 1046×304 and centered on that canvas. The web mark must
 * use the same scale and the same window center — not 100vh (which can
 * be the inset WebView) and not a magic width.
 *
 * On App Store 1.0.6 / TestFlight 1.0.5, ios.contentInset is "always",
 * so window.innerHeight is smaller than the screen. The boot overlay is
 * nevertheless position:fixed; inset:0, and with viewport-fit=cover that
 * box often already covers the full window. Treating innerHeight as
 * proof the mark needs a safe-area translateY over-shifts it (Cadre's
 * 420×912 @3x recording of 1.0.6-web.15: the web mark sat 18pt / 54px
 * above the native mark for the whole 240ms handoff). Only shift when
 * the overlay itself is shorter than the screen.
 */

export const NATIVE_HIDE_FADE_MS = 240;

/** Canvas and ink of ios/App/App/Assets.xcassets/Splash.imageset. */
export const NATIVE_SPLASH_CANVAS = 2732;
export const NATIVE_MARK_INK_WIDTH = 1046;
/** Displayed width of ether-wordmark-splash.webp (840×269). */
export const WEB_MARK_ASSET_WIDTH = 840;
/** Measured ink width of that webp (18px pad on each side; not 800). */
export const WEB_MARK_INK_WIDTH = 804;

/**
 * CSS width fallback before JS measures the screen. Prefer
 * --splash-mark-width, which applySplashHandoff sets from screen bounds
 * and splashMarkWidthPx().
 */
export const SPLASH_MARK_WIDTH_CSS =
  "var(--splash-mark-width, calc(100lvh * 1046 / 2732 * 840 / 804))";

const INSET_SLOP_PX = 8;

/** Aspect-fill scale of the 2732 canvas on the full window, times the web asset. */
export function splashMarkWidthPx(windowWidth: number, windowHeight: number): number {
  if (!(windowWidth > 0) || !(windowHeight > 0)) return 0;
  const scale = Math.max(windowWidth, windowHeight) / NATIVE_SPLASH_CANVAS;
  return scale * NATIVE_MARK_INK_WIDTH * (WEB_MARK_ASSET_WIDTH / WEB_MARK_INK_WIDTH);
}

export function isWebViewInset(input: { innerHeight: number; screenHeight: number }): boolean {
  if (!(input.screenHeight > 0) || !(input.innerHeight > 0)) return false;
  return input.screenHeight - input.innerHeight > INSET_SLOP_PX;
}

/**
 * Vertical translation, in CSS pixels, that puts a flex-centered mark on
 * the window center when the overlay itself is the inset box. Zero when
 * the overlay is already as tall as the screen (the LaunchScreen window).
 */
export function splashShiftYFromOverlay(input: {
  screenHeight: number;
  overlayHeight: number;
  overlayTop: number;
  safeAreaTop: number;
  safeAreaBottom: number;
}): number {
  if (!(input.screenHeight > 0) || !(input.overlayHeight > 0)) return 0;
  if (Math.abs(input.overlayHeight - input.screenHeight) <= INSET_SLOP_PX) return 0;
  const windowCenterClient = input.screenHeight / 2 - input.safeAreaTop;
  const overlayCenter = input.overlayTop + input.overlayHeight / 2;
  return windowCenterClient - overlayCenter;
}

/**
 * @deprecated Use splashShiftYFromOverlay. Kept for the true-inset case:
 * (safeAreaBottom - safeAreaTop) / 2 equals that helper when the overlay
 * is exactly the safe-area box at client y = 0.
 */
export function splashInsetShiftY(input: {
  inset: boolean;
  safeAreaTop: number;
  safeAreaBottom: number;
}): number {
  if (!input.inset) return 0;
  return (input.safeAreaBottom - input.safeAreaTop) / 2;
}

export function applySplashHandoff(target: Document = document): boolean {
  const win = target.defaultView;
  if (!win) return false;
  const native = isNativeShell(win);
  target.documentElement.classList.toggle("ether-native", native);

  const screenW = win.screen?.width ?? 0;
  const screenH = win.screen?.height ?? 0;
  if (screenW > 0 && screenH > 0) {
    const markW = splashMarkWidthPx(screenW, screenH);
    const style = target.documentElement.style;
    style.setProperty("--splash-win-w", `${screenW}px`);
    style.setProperty("--splash-win-h", `${screenH}px`);
    style.setProperty("--splash-mark-width", `${markW}px`);
  }

  if (!native) {
    target.documentElement.classList.remove("ether-splash-inset");
    target.documentElement.style.setProperty("--splash-shift-y", "0px");
    return false;
  }

  const overlay =
    target.getElementById("boot-splash") ?? target.querySelector(".ether-splash");
  const rect = overlay?.getBoundingClientRect();
  const safe = readSafeAreaInsets(target);
  const shift = rect
    ? splashShiftYFromOverlay({
        screenHeight: screenH,
        overlayHeight: rect.height,
        overlayTop: rect.top,
        safeAreaTop: safe.top,
        safeAreaBottom: safe.bottom,
      })
    : 0;
  target.documentElement.style.setProperty("--splash-shift-y", `${shift}px`);
  const inset = Math.abs(shift) > 0.5;
  target.documentElement.classList.toggle("ether-splash-inset", inset);
  return inset;
}

function readSafeAreaInsets(target: Document): { top: number; bottom: number } {
  const probe = target.createElement("div");
  probe.style.cssText =
    "position:fixed;left:0;top:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top, 0px) 0 env(safe-area-inset-bottom, 0px) 0";
  (target.body ?? target.documentElement).appendChild(probe);
  const cs = target.defaultView?.getComputedStyle(probe);
  const top = Number.parseFloat(cs?.paddingTop ?? "0") || 0;
  const bottom = Number.parseFloat(cs?.paddingBottom ?? "0") || 0;
  probe.remove();
  return { top, bottom };
}

export function isNativeShell(win: Window): boolean {
  try {
    if (win.location.protocol === "capacitor:") return true;
    const cap = (win as Window & { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
    return Boolean(cap?.isNativePlatform?.());
  } catch {
    return false;
  }
}
