import { useEffect, useLayoutEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { SplashScreen } from "@capacitor/splash-screen";
import wordmark from "@/assets/ether-wordmark-splash.webp";
import { POWER_MS, REDUCED_MS } from "@/lib/etherSplash";
import { SPLASH_LIFT_MS, SPLASH_MAX_WAIT_MS, onFirstScreenReady, splashLiftDelay } from "@/lib/bootReady";
import { shotSessionEnabled } from "@/lib/shotSession";

async function hideNativeSplash() {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await SplashScreen.hide({ fadeOutDuration: 0 });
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
  const total = reduced ? REDUCED_MS : POWER_MS;

  useLayoutEffect(() => {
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
    const img = boot.querySelector("img");
    img?.classList.add("ether-splash-mark");
    if (img) img.style.animationDuration = `${total}ms`;
  }, [reduced, skip, total]);

  useEffect(() => {
    void hideNativeSplash();
    if (skip) {
      setGone(true);
      return;
    }
    // The splash stays until the first screen has rendered, so it never lifts
    // onto the landing page or a loading line. The cap keeps it from sticking.
    const startedAt = performance.now();
    let liftTimer = 0;
    let removeTimer = 0;
    let lifted = false;
    const lift = () => {
      if (lifted) return;
      lifted = true;
      document.getElementById("boot-splash")?.classList.add("is-lifting");
      setLifting(true);
      removeTimer = window.setTimeout(() => {
        document.getElementById("boot-splash")?.remove();
        setGone(true);
      }, SPLASH_LIFT_MS + 40);
    };
    const stopWaiting = onFirstScreenReady(() => {
      const delay = splashLiftDelay({ elapsedMs: performance.now() - startedAt, ready: true, reduced });
      liftTimer = window.setTimeout(lift, delay ?? 0);
    });
    const capTimer = window.setTimeout(lift, SPLASH_MAX_WAIT_MS);
    return () => {
      stopWaiting();
      window.clearTimeout(liftTimer);
      window.clearTimeout(removeTimer);
      window.clearTimeout(capTimer);
    };
  }, [skip, reduced]);

  if (hasBoot || gone || skip) return null;

  return (
    <div
      className={["ether-splash", reduced ? "is-reduced" : "", lifting ? "is-lifting" : ""].filter(Boolean).join(" ")}
      aria-hidden="true"
    >
      <img
        src={wordmark}
        alt=""
        width={840}
        height={269}
        fetchPriority="high"
        decoding="async"
        className="ether-splash-mark block h-auto w-[min(86vw,26rem)] max-w-full object-contain"
        style={{ animationDuration: `${total}ms` }}
      />
    </div>
  );
}
