import { useEffect, useLayoutEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { SplashScreen } from "@capacitor/splash-screen";
import wordmark from "@/assets/ether-wordmark-splash.webp";
import { LIFT_VEIL_HOLD_MS, splashHoldMs, splashIntroMs } from "@/lib/etherSplash";
import { SPLASH_MAX_WAIT_MS, onFirstScreenReady, splashLiftDelay, splashLiftMs } from "@/lib/bootReady";
import { NATIVE_HIDE_FADE_MS, SPLASH_MARK_WIDTH_CSS, applySplashHandoff } from "@/lib/splashHandoff";
import { shotSessionEnabled } from "@/lib/shotSession";

async function hideNativeSplash() {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await SplashScreen.hide({ fadeOutDuration: NATIVE_HIDE_FADE_MS });
  } catch {
    // Web and tests have no native splash to dismiss.
  }
}

export function EtherSplash() {
  const [gone, setGone] = useState(false);
  const [hasBoot, setHasBoot] = useState(false);
  const [lifting, setLifting] = useState(false);
  const skip = shotSessionEnabled();
  const reduced =
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const nativeHandoff = typeof window !== "undefined" && Capacitor.isNativePlatform();
  const introMs = splashIntroMs({ reduced, nativeHandoff });
  const holdMs = splashHoldMs({ reduced, nativeHandoff });
  const liftMs = splashLiftMs({ reduced });

  useLayoutEffect(() => {
    applySplashHandoff();
    const boot = document.getElementById("boot-splash");
    if (!boot) return;
    setHasBoot(true);
    if (skip) {
      boot.remove();
      return;
    }
    // One image, painted from HTML. A second copy here was covering it and
    // moving the LCP to after JavaScript.
    boot.classList.add("ether-splash");
    if (reduced) boot.classList.add("is-reduced");
    if (nativeHandoff) boot.classList.add("is-native");
    const img = boot.querySelector("img");
    img?.classList.add("ether-splash-mark");
    if (img) img.style.animationDuration = `${introMs}ms`;
  }, [introMs, nativeHandoff, reduced, skip]);

  useEffect(() => {
    if (skip) {
      void hideNativeSplash();
      setGone(true);
      return;
    }
    let cancelled = false;
    let hideTimer = 0;
    let liftTimer = 0;
    let removeTimer = 0;
    let fadeTimer = 0;
    let lifted = false;
    let screenReady = false;
    const startedAt = performance.now();
    let introUntil = startedAt + holdMs;

    const lift = () => {
      if (lifted) return;
      lifted = true;
      const boot = document.getElementById("boot-splash");
      boot?.style.setProperty("--splash-lift-ms", `${liftMs}ms`);
      if (!reduced && liftMs > LIFT_VEIL_HOLD_MS) {
        boot?.style.setProperty("--splash-lift-hold-ms", `${LIFT_VEIL_HOLD_MS}ms`);
        boot?.style.setProperty("--splash-lift-fade-ms", `${liftMs - LIFT_VEIL_HOLD_MS}ms`);
      }
      boot?.classList.remove("is-breathing");
      boot?.classList.add("is-lifting");
      setLifting(true);
      removeTimer = window.setTimeout(() => {
        document.getElementById("boot-splash")?.remove();
        setGone(true);
      }, liftMs + 40);
    };
    const armLift = () => {
      if (lifted || !screenReady) return;
      const delay = splashLiftDelay({
        elapsedMs: performance.now() - startedAt,
        ready: true,
        introMs: introUntil - startedAt,
      });
      window.clearTimeout(liftTimer);
      liftTimer = window.setTimeout(lift, delay ?? 0);
    };

    const reveal = async () => {
      // Let the web mark paint in place, and let a late safe-area inset settle,
      // before fading the native splash. A 0ms hide was a hard cut onto a
      // mark that then blinked and jumped down.
      applySplashHandoff();
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      if (cancelled) return;
      const hideStarted = performance.now();
      await hideNativeSplash();
      if (cancelled) return;
      // Start the breath only after the 240ms LaunchScreen fade has finished,
      // so the glow is not hidden under the native overlay. The lift follows.
      if (nativeHandoff && !reduced) {
        const remaining = Math.max(0, NATIVE_HIDE_FADE_MS - (performance.now() - hideStarted));
        if (remaining > 0) {
          await new Promise<void>((resolve) => {
            fadeTimer = window.setTimeout(resolve, remaining);
          });
        }
        if (cancelled) return;
        document.getElementById("boot-splash")?.classList.add("is-breathing");
        introUntil = performance.now() + introMs;
        armLift();
      }
    };
    hideTimer = window.setTimeout(() => {
      void reveal();
    }, 0);

    const stopWaiting = onFirstScreenReady(() => {
      screenReady = true;
      armLift();
    });
    const capTimer = window.setTimeout(lift, SPLASH_MAX_WAIT_MS);
    return () => {
      cancelled = true;
      stopWaiting();
      window.clearTimeout(hideTimer);
      window.clearTimeout(liftTimer);
      window.clearTimeout(removeTimer);
      window.clearTimeout(fadeTimer);
      window.clearTimeout(capTimer);
    };
  }, [holdMs, introMs, liftMs, nativeHandoff, reduced, skip]);

  if (hasBoot || gone || skip) return null;

  return (
    <div
      className={[
        "ether-splash",
        reduced ? "is-reduced" : "",
        nativeHandoff ? "is-native" : "",
        lifting ? "is-lifting" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      aria-hidden="true"
    >
      <img
        src={wordmark}
        alt=""
        width={840}
        height={269}
        fetchPriority="high"
        decoding="async"
        className="ether-splash-mark block object-contain"
        style={{ width: `min(${SPLASH_MARK_WIDTH_CSS}, 26rem)`, animationDuration: `${introMs}ms` }}
      />
    </div>
  );
}
