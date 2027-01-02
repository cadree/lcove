import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { useNativeKeyboardInset } from "@/hooks/useNativeKeyboardInset";
import { threadFrameExtent, threadShellStyle } from "@/lib/keyboardViewport";

/**
 * Style for the DM thread shell so it stays inside the visual viewport
 * while the keyboard is open, including after an iOS visual-viewport pan.
 */
export function useThreadShellStyle(): CSSProperties {
  const keyboardHeight = useNativeKeyboardInset();
  const fullHeightRef = useRef(typeof window !== "undefined" ? window.innerHeight : 0);
  const [style, setStyle] = useState<CSSProperties>({});

  useLayoutEffect(() => {
    const read = () => {
      const viewport = window.visualViewport;
      const offsetTop = viewport?.offsetTop ?? 0;
      const visualHeight = viewport?.height ?? window.innerHeight;
      if (keyboardHeight <= 0 && offsetTop <= 0) {
        fullHeightRef.current = window.innerHeight;
      }
      setStyle(threadShellStyle(offsetTop, visualHeight, fullHeightRef.current, keyboardHeight));
      const extent = threadFrameExtent(offsetTop, visualHeight, fullHeightRef.current, keyboardHeight);
      const root = document.documentElement;
      if (extent) root.style.setProperty("--thread-frame-extent", `${extent}px`);
      else root.style.removeProperty("--thread-frame-extent");
    };
    read();
    const viewport = window.visualViewport;
    viewport?.addEventListener("resize", read);
    viewport?.addEventListener("scroll", read);
    window.addEventListener("resize", read);
    window.addEventListener("scroll", read);
    return () => {
      viewport?.removeEventListener("resize", read);
      viewport?.removeEventListener("scroll", read);
      window.removeEventListener("resize", read);
      window.removeEventListener("scroll", read);
      document.documentElement.style.removeProperty("--thread-frame-extent");
    };
  }, [keyboardHeight]);

  return style;
}
