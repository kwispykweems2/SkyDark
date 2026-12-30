import { useEffect, useState } from "react";

/** Phone-sized screens (below Tailwind's `sm`). */
export const PHONE_QUERY = "(max-width: 639px)";

/** Whether the viewport matches a CSS media query; updates when it changes (e.g. on rotation). False where matchMedia is missing. */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia?.(query).matches ?? false);

  useEffect(() => {
    const list = window.matchMedia?.(query);
    if (!list) return;
    const update = () => setMatches(list.matches);
    update();
    list.addEventListener("change", update);
    return () => list.removeEventListener("change", update);
  }, [query]);

  return matches;
}
