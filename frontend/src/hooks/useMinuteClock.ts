import { useEffect, useState } from "react";

/**
 * Formatted clock text that re-renders only when the displayed minute changes.
 * The timer is aligned to the minute boundary (one wake-up per minute instead of one per second)
 * and is paused while the page is hidden.
 */
export function useMinuteClock(): string {
  const format = () =>
    new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  const [time, setTime] = useState(format);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      const now = new Date();
      const wait = 60_000 - (now.getSeconds() * 1000 + now.getMilliseconds()) + 50;
      timer = setTimeout(() => {
        setTime(format());
        schedule();
      }, wait);
    };
    const onVisible = () => {
      if (document.hidden) return;
      clearTimeout(timer);
      setTime(format());
      schedule();
    };
    schedule();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  return time;
}
