/**
 * Top safe-area is applied once.
 *
 * `html` pads the page by env(safe-area-inset-top). On App Store 1.0.6 /
 * TestFlight 1.0.5 the native WebView is also inset (capacitor
 * ios.contentInset "always"), so that CSS padding is a second empty band
 * above every page. When the WebView is shorter than the screen, mark
 * `html.ether-webview-inset` and the CSS drops its own top padding.
 * A binary with contentInset "never" fills the screen, so the class stays
 * off and CSS remains the only inset.
 */
export const WEBVIEW_INSET_CLASS = "ether-webview-inset";

const INSET_SLOP_PX = 8;

export function isInsetWebView(input: {
  iosApp: boolean;
  innerWidth: number;
  innerHeight: number;
  screenWidth: number;
  screenHeight: number;
}): boolean {
  if (!input.iosApp) return false;
  if (!(input.innerHeight > 0) || !(input.screenHeight > 0) || !(input.screenWidth > 0)) return false;
  const portrait = input.innerHeight >= input.innerWidth;
  const screenTall = portrait
    ? Math.max(input.screenWidth, input.screenHeight)
    : Math.min(input.screenWidth, input.screenHeight);
  return screenTall - input.innerHeight > INSET_SLOP_PX;
}

export function markInsetWebView(iosApp: boolean): boolean {
  if (typeof window === "undefined") return false;
  const inset = isInsetWebView({
    iosApp,
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
    screenWidth: window.screen?.width ?? 0,
    screenHeight: window.screen?.height ?? 0,
  });
  document.documentElement.classList.toggle(WEBVIEW_INSET_CLASS, inset);
  return inset;
}
