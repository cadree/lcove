/**
 * Align the web boot mark with the native LaunchScreen wordmark.
 *
 * The storyboard / Capacitor splash is centered in the full window. On
 * App Store 1.0.6 and TestFlight 1.0.5, ios.contentInset is "always", so
 * the WebView can sit in the safe-area box and a flex-centered mark lands
 * a little low. The next native build should set contentInset to "never";
 * this helper then returns a zero shift once the viewport is full-screen.
 */

export const NATIVE_HIDE_FADE_MS = 240;

/** Ink width of the ETHER mark in the 2732px native splash image. */
export const NATIVE_SPLASH_CANVAS = 2732;
export const NATIVE_MARK_INK_WIDTH = 1046;
/** Displayed width of the 840px web asset; the ink itself is 800px. */
export const WEB_MARK_ASSET_WIDTH = 840;
export const WEB_MARK_INK_WIDTH = 800;

/** CSS width that matches the native aspect-fill mark on a phone. */
export const SPLASH_MARK_WIDTH_CSS =
  "calc(100vh * 1046 / 2732 * 840 / 800)";

const INSET_SLOP_PX = 8;

export function isWebViewInset(input: { innerHeight: number; screenHeight: number }): boolean {
  if (!(input.screenHeight > 0) || !(input.innerHeight > 0)) return false;
  return input.screenHeight - input.innerHeight > INSET_SLOP_PX;
}

/**
 * Vertical translation, in CSS pixels, that puts a flex-centered mark on
 * the window center when the WebView itself is inset by the safe area.
 * Zero when the WebView is already full-screen.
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
  if (!native) {
    target.documentElement.classList.remove("ether-splash-inset");
    return false;
  }
  const inset = isWebViewInset({
    innerHeight: win.innerHeight,
    screenHeight: win.screen?.height ?? 0,
  });
  target.documentElement.classList.toggle("ether-splash-inset", inset);
  return inset;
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
