export const FADE_IN_MS = 280;
export const PULSE_MS = 720;
export const REDUCED_FADE_IN_MS = 200;

/** Web launch: fade in, then one soft pulse. */
export const INTRO_MS = FADE_IN_MS + PULSE_MS;
/** Native launch: the mark is already on screen, so only the pulse runs. */
export const NATIVE_INTRO_MS = PULSE_MS;
export const REDUCED_INTRO_MS = REDUCED_FADE_IN_MS;
export const NATIVE_REDUCED_INTRO_MS = 0;

/** Softest point of the pulse. Never a full blink. */
export const PULSE_LOGO_FLOOR = 0.82;
export const PULSE_BRIGHTNESS_PEAK = 1.08;

export type SplashMotion = { reduced: boolean; nativeHandoff: boolean };

export type SplashFrame = { logo: number; brightness: number };

function mix(a: number, b: number, t: number) {
  const p = Math.min(1, Math.max(0, t));
  return a + (b - a) * p;
}

function easeInOut(t: number) {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

export function splashIntroMs(motion: SplashMotion): number {
  if (motion.reduced) return motion.nativeHandoff ? NATIVE_REDUCED_INTRO_MS : REDUCED_INTRO_MS;
  return motion.nativeHandoff ? NATIVE_INTRO_MS : INTRO_MS;
}

/** Mark opacity and brightness during the intro. The overlay fade is separate. */
export function splashFrame(t: number, motion: SplashMotion = { reduced: false, nativeHandoff: false }): SplashFrame {
  if (motion.reduced) {
    if (motion.nativeHandoff) return { logo: 1, brightness: 1 };
    if (t <= 0) return { logo: 0, brightness: 1 };
    const p = Math.min(1, t / REDUCED_FADE_IN_MS);
    return { logo: p, brightness: 1 };
  }

  if (motion.nativeHandoff) {
    return pulseFrame(t);
  }

  if (t <= 0) return { logo: 0, brightness: 1 };
  if (t < FADE_IN_MS) {
    return { logo: mix(0, 1, easeInOut(t / FADE_IN_MS)), brightness: 1 };
  }
  return pulseFrame(t - FADE_IN_MS);
}

function pulseFrame(t: number): SplashFrame {
  if (t <= 0) return { logo: 1, brightness: 1 };
  if (t >= PULSE_MS) return { logo: 1, brightness: 1 };
  const p = easeInOut(t / PULSE_MS);
  // One rise and fall: 0 → 1 → 0 over the pulse.
  const hill = p < 0.5 ? p / 0.5 : 1 - (p - 0.5) / 0.5;
  return {
    logo: mix(1, PULSE_LOGO_FLOOR, hill),
    brightness: mix(1, PULSE_BRIGHTNESS_PEAK, hill),
  };
}
