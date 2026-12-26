import { useState, useEffect, useCallback, useRef } from "react";

/**
 * Tracks user activity and sets isIdle to true after idleMinutes of no activity.
 * Listens to mouse, keyboard, touch, and scroll. Resets on any activity.
 * With holdIdle, pointer activity does not end the idle state: whatever covers the
 * screen has to call reset() itself, once the whole tap has landed on it.
 */
export function useIdleDetection(idleMinutes: number, enabled: boolean, holdIdle = false) {
  const [isIdle, setIsIdle] = useState(false);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const holdIdleRef = useRef(holdIdle);
  holdIdleRef.current = holdIdle;

  // Leaves the timer running, so the idle state comes back after the next quiet period.
  const reset = useCallback(() => setIsIdle(false), []);

  useEffect(() => {
    const validMinutes = Number.isFinite(idleMinutes) && idleMinutes > 0;
    if (!enabled || !validMinutes) {
      setIsIdle(false);
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
      return;
    }

    const delayMs = idleMinutes * 60 * 1000;

    const scheduleIdle = () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      timeoutRef.current = setTimeout(() => {
        timeoutRef.current = null;
        setIsIdle(true);
      }, delayMs);
    };

    const lastScheduledRef = { current: 0 };
    const THROTTLE_MS = 500;
    const onActivity = (e: Event) => {
      if (!holdIdleRef.current || e.type === "keydown") setIsIdle(false);
      const now = Date.now();
      if (now - lastScheduledRef.current >= THROTTLE_MS) {
        lastScheduledRef.current = now;
        scheduleIdle();
      }
    };

    scheduleIdle();

    const events: (keyof WindowEventMap)[] = ["mousemove", "mousedown", "keydown", "touchstart", "scroll", "click"];
    events.forEach((ev) => {
      window.addEventListener(ev, onActivity, ev === "scroll" ? { passive: true } : false);
    });

    return () => {
      events.forEach((ev) => {
        window.removeEventListener(ev, onActivity);
      });
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
    };
  }, [enabled, idleMinutes]);

  return { isIdle, reset };
}
