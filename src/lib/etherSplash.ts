export const FADE_IN_MS = 240;
export const BREATH_MS = 480;
export const REDUCED_FADE_IN_MS = 200;

/** Web launch: fade in, then one glow breath. */
export const INTRO_MS = FADE_IN_MS + BREATH_MS;
/** Native launch: the mark is already on screen, so only the breath runs. */
export const NATIVE_INTRO_MS = BREATH_MS;
/** Wait for the LaunchScreen fade (must match NATIVE_HIDE_FADE_MS) before the native breath. */
export const NATIVE_BREATH_DELAY_MS = 240;
export const REDUCED_INTRO_MS = REDUCED_FADE_IN_MS;
export const NATIVE_REDUCED_INTRO_MS = 0;

/** Logo stays fully visible during the breath. No opacity dip. */
export const BREATH_LOGO_FLOOR = 1;
/** Peak brightness of the neon glow breath. */
export const BREATH_BRIGHTNESS_PEAK = 1.08;
/** Peak of the pink bloom, 0–1, mapped to a soft drop-shadow. */
export const BREATH_GLOW_PEAK = 1;

/** Exit: a 5% zoom-through dissolve as the first screen fades in under the veil. */
export const LIFT_SCALE_END = 1.05;
export const LIFT_BLUR_PX = 5;
/** Keep the veil opaque for this long so the 5% zoom is visible, then dissolve. */
export const LIFT_VEIL_HOLD_MS = 240;

export type SplashMotion = { reduced: boolean; nativeHandoff: boolean };

export type SplashFrame = { logo: number; brightness: number; glow: number };

export type SplashLiftFrame = { veil: number; mark: number; scale: number; blur: number };

function mix(a: number, b: number, t: number) {
  const p = Math.min(1, Math.max(0, t));
  return a + (b - a) * p;
}

function easeInOut(t: number) {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

/** Approximate cubic-bezier(0.16, 1, 0.3, 1): fast start, soft landing. */
function easeOutSoft(t: number) {
  const p = Math.min(1, Math.max(0, t));
  return 1 - Math.pow(1 - p, 3);
}

export function splashIntroMs(motion: SplashMotion): number {
  if (motion.reduced) return motion.nativeHandoff ? NATIVE_REDUCED_INTRO_MS : REDUCED_INTRO_MS;
  return motion.nativeHandoff ? NATIVE_INTRO_MS : INTRO_MS;
}

/** Time from launch until the lift may start. On iOS this includes the native splash fade, so the breath is not covered. Reduced motion is unchanged. */
export function splashHoldMs(motion: SplashMotion): number {
  const intro = splashIntroMs(motion);
  if (motion.reduced || !motion.nativeHandoff) return intro;
  return intro + NATIVE_BREATH_DELAY_MS;
}

/** Mark opacity, brightness, and glow during the intro. The overlay fade is separate. */
export function splashFrame(t: number, motion: SplashMotion = { reduced: false, nativeHandoff: false }): SplashFrame {
  if (motion.reduced) {
    if (motion.nativeHandoff) return { logo: 1, brightness: 1, glow: 0 };
    if (t <= 0) return { logo: 0, brightness: 1, glow: 0 };
    const p = Math.min(1, t / REDUCED_FADE_IN_MS);
    return { logo: p, brightness: 1, glow: 0 };
  }

  if (motion.nativeHandoff) {
    return breathFrame(t);
  }

  if (t <= 0) return { logo: 0, brightness: 1, glow: 0 };
  if (t < FADE_IN_MS) {
    return { logo: mix(0, 1, easeInOut(t / FADE_IN_MS)), brightness: 1, glow: 0 };
  }
  return breathFrame(t - FADE_IN_MS);
}

function breathFrame(t: number): SplashFrame {
  if (t <= 0 || t >= BREATH_MS) return { logo: 1, brightness: 1, glow: 0 };
  const p = easeInOut(t / BREATH_MS);
  const hill = p < 0.5 ? p / 0.5 : 1 - (p - 0.5) / 0.5;
  return {
    logo: BREATH_LOGO_FLOOR,
    brightness: mix(1, BREATH_BRIGHTNESS_PEAK, hill),
    glow: mix(0, BREATH_GLOW_PEAK, hill),
  };
}

/** Overlay veil, mark scale, and blur once the intro has finished and the lift starts. */
export function splashLiftFrame(t: number, liftMs: number): SplashLiftFrame {
  if (t <= 0) return { veil: 1, mark: 1, scale: 1, blur: 0 };
  if (t >= liftMs) return { veil: 0, mark: 0, scale: LIFT_SCALE_END, blur: LIFT_BLUR_PX };
  const p = easeOutSoft(t / liftMs);
  const hold = liftMs > LIFT_VEIL_HOLD_MS ? LIFT_VEIL_HOLD_MS : 0;
  const veil = hold && t <= hold ? 1 : 1 - easeOutSoft((t - hold) / (liftMs - hold));
  return {
    veil,
    mark: veil,
    scale: mix(1, LIFT_SCALE_END, p),
    blur: mix(0, LIFT_BLUR_PX, p),
  };
}
