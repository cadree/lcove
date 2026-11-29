/**
 * Launch handoff. The splash used to lift on a fixed timer. On a slower phone
 * that timer ran out before the first screen existed, so the splash lifted onto
 * the landing page or a "Loading..." line and then jumped to the feed. Now the
 * first screen says when it is ready and the splash waits for it.
 */

/** Default intro length when the caller has not passed one (web, no reduced motion). */
export const SPLASH_HOLD_MS = 720;
export const SPLASH_REDUCED_HOLD_MS = 200;
/** The overlay fade itself. A longer ease-out so the first screen is revealed, not cut. */
export const SPLASH_LIFT_MS = 600;
/** Reduced-motion exit: opacity only, no scale or blur. */
export const SPLASH_REDUCED_LIFT_MS = 240;
/** Never hold the splash past this, whatever the app is doing. */
export const SPLASH_MAX_WAIT_MS = 4000;

export function splashLiftMs(input: { reduced?: boolean } = {}): number {
  return input.reduced ? SPLASH_REDUCED_LIFT_MS : SPLASH_LIFT_MS;
}

/**
 * How long to wait before starting the fade, or null to keep waiting.
 * Waits for the first screen and for the intro motion to finish; gives up at the cap. Pass introMs so a native handoff or reduced-motion launch is not held for a web fade-in it did not play.
 */
export function splashLiftDelay(input: {
  elapsedMs: number;
  ready: boolean;
  reduced?: boolean;
  introMs?: number;
}): number | null {
  const { elapsedMs, ready } = input;
  if (elapsedMs >= SPLASH_MAX_WAIT_MS) return 0;
  if (!ready) return null;
  const hold =
    input.introMs ?? (input.reduced ? SPLASH_REDUCED_HOLD_MS : SPLASH_HOLD_MS);
  return Math.max(0, hold - elapsedMs);
}

/**
 * Whether the public landing page must stay unmounted for now. A signed-in
 * member who opens the app at "/" is sent to the feed; without this the landing
 * page rendered for a moment first. On iOS the session lives in native storage
 * and is read asynchronously, so a native launch cannot know yet. On the web a
 * stored session token is a synchronous hint.
 */
export function landingHeld(input: {
  isLandingRoute: boolean;
  signedIn: boolean;
  authLoading: boolean;
  native: boolean;
  storedSession: boolean;
}): boolean {
  if (!input.isLandingRoute) return false;
  if (input.signedIn) return true;
  return input.authLoading && (input.native || input.storedSession);
}

let firstScreenReady = false;
const waiting = new Set<() => void>();

let fallbacks = 0;
let bootCommitted = false;
const settle = () => {
  if (bootCommitted && fallbacks === 0) markFirstScreenReady();
};

/**
 * The route Suspense fallback calls this while it is on screen. React may run
 * the effect of a sibling of a suspended route before the route has loaded, so
 * "BootReady mounted" alone is not proof the screen is there. The first screen
 * is ready once BootReady has mounted and no fallback is showing.
 */
export function routeFallbackShown(): () => void {
  fallbacks += 1;
  return () => {
    fallbacks -= 1;
    settle();
  };
}

/** BootReady calls this on mount. The timeout lets a fallback committed in the same pass register first. */
export function routeTreeCommitted(): void {
  bootCommitted = true;
  setTimeout(settle, 0);
}

/** Called once the first routed screen has committed. Safe to call again. */
export function markFirstScreenReady(): void {
  if (firstScreenReady) return;
  firstScreenReady = true;
  waiting.forEach((callback) => callback());
  waiting.clear();
}

/** Runs `callback` once the first screen is ready (now, if it already is). Returns a cancel function. */
export function onFirstScreenReady(callback: () => void): () => void {
  if (firstScreenReady) {
    callback();
    return () => undefined;
  }
  waiting.add(callback);
  return () => {
    waiting.delete(callback);
  };
}
