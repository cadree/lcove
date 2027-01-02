import { useCallback, useEffect, useRef, type MouseEvent, type PointerEvent } from 'react';

const HOLD_MS = 450;
const MOVE_SLOP_PX = 10;

/**
 * Press and hold on an element to run an action (a message's options).
 * Moving the finger (scrolling) or lifting early cancels. The system's own
 * long-press menu on that element is suppressed. The finger is still down
 * when the action runs; its release is swallowed so it cannot pick whatever
 * the action put under it (Radix menu items select on pointerup).
 */
function swallowRelease() {
  const stop = (event: Event) => {
    event.stopPropagation();
    event.preventDefault();
  };
  const done = () => {
    window.removeEventListener('pointerup', onUp, true);
    window.removeEventListener('click', stop, true);
  };
  const onUp = (event: Event) => {
    stop(event);
    window.removeEventListener('pointerup', onUp, true);
    // The click that follows this release, if any, comes right after it.
    window.setTimeout(done, 400);
  };
  window.addEventListener('pointerup', onUp, true);
  window.addEventListener('click', stop, true);
}

export function useLongPress(onLongPress: (key: string) => void) {
  const timer = useRef<number | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);

  const cancel = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    start.current = null;
  }, []);

  useEffect(() => cancel, [cancel]);

  return useCallback(
    (key: string) => ({
      onPointerDown: (event: PointerEvent<HTMLElement>) => {
        if (event.button !== 0) return;
        cancel();
        start.current = { x: event.clientX, y: event.clientY };
        timer.current = window.setTimeout(() => {
          timer.current = null;
          start.current = null;
          navigator.vibrate?.(10);
          swallowRelease();
          onLongPress(key);
        }, HOLD_MS);
      },
      onPointerMove: (event: PointerEvent<HTMLElement>) => {
        const from = start.current;
        if (from && Math.hypot(event.clientX - from.x, event.clientY - from.y) > MOVE_SLOP_PX) cancel();
      },
      onPointerUp: cancel,
      onPointerLeave: cancel,
      onPointerCancel: cancel,
      onContextMenu: (event: MouseEvent<HTMLElement>) => event.preventDefault(),
    }),
    [cancel, onLongPress],
  );
}
