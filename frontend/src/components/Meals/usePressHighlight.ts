import { useCallback, useEffect, useRef, useState } from "react";
import type { TouchEvent as ReactTouchEvent, MouseEvent as ReactMouseEvent } from "react";

/** How long a finger must rest on a cell before it lights up (a quick swipe never gets this far). */
const PRESS_DELAY_MS = 150;
/** Moving further than this means the finger is scrolling, not pressing. */
const MOVE_SLOP_PX = 10;
/** WebKit sends copies of touches as mouse events; ignore mouse input this soon after a touch. */
const TOUCH_MOUSE_GAP_MS = 1500;

/**
 * Press highlight for touch screens.
 *
 * CSS :hover/:active stick to whatever element a finger first lands on, so a swipe across the
 * meal grid lit up the cells under it. This lights a cell only after the finger has stayed put
 * for a moment, and clears it as soon as the finger moves, lifts or anything scrolls.
 */
export function usePressHighlight() {
  const [pressed, setPressed] = useState<string | null>(null);
  const press = useRef<{ x: number; y: number; timer: number } | null>(null);
  const lastTouch = useRef(0);

  const cancel = useCallback(() => {
    if (press.current) window.clearTimeout(press.current.timer);
    press.current = null;
    setPressed(null);
  }, []);

  const start = useCallback(
    (key: string, x: number, y: number) => {
      cancel();
      press.current = { x, y, timer: window.setTimeout(() => setPressed(key), PRESS_DELAY_MS) };
    },
    [cancel]
  );

  useEffect(() => {
    const move = (x: number, y: number) => {
      const p = press.current;
      if (p && Math.hypot(x - p.x, y - p.y) > MOVE_SLOP_PX) cancel();
    };
    const onTouchMove = (e: TouchEvent) => {
      const t = e.touches[0];
      if (t) move(t.clientX, t.clientY);
    };
    const onMouseMove = (e: MouseEvent) => move(e.clientX, e.clientY);
    const onScroll = () => {
      if (press.current) cancel();
    };
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("touchend", cancel);
    window.addEventListener("touchcancel", cancel);
    window.addEventListener("mouseup", cancel);
    window.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => {
      if (press.current) window.clearTimeout(press.current.timer);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("touchend", cancel);
      window.removeEventListener("touchcancel", cancel);
      window.removeEventListener("mouseup", cancel);
      window.removeEventListener("scroll", onScroll, { capture: true });
    };
  }, [cancel]);

  /** Props to spread on a pressable element. */
  const pressProps = useCallback(
    (key: string) => ({
      onTouchStart: (e: ReactTouchEvent) => {
        lastTouch.current = Date.now();
        const t = e.touches[0];
        if (t) start(key, t.clientX, t.clientY);
      },
      onMouseDown: (e: ReactMouseEvent) => {
        if (Date.now() - lastTouch.current < TOUCH_MOUSE_GAP_MS) return;
        start(key, e.clientX, e.clientY);
      },
    }),
    [start]
  );

  return { pressed, pressProps };
}
