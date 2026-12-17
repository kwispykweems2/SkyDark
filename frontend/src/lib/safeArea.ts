/**
 * Space taken by the system bars (status bar, navigation buttons) at the edges of the screen.
 *
 * Home Assistant's Android app doesn't support CSS env(safe-area-inset-*); it reports the sizes in
 * --safe-area-inset-top/right/bottom/left on its own page instead. SkyDark runs in an iframe inside
 * HA, and an iframe is a separate document that doesn't get those variables, so the bottom
 * navigation ended up under the Android buttons. syncSafeAreaInsets() copies them in.
 * index.css then combines them with env() (iOS, desktop) as --sk-safe-bottom.
 */

const SIDES = ["top", "right", "bottom", "left"] as const;

/** The frame this app is shown in, or null at the top level or when the parent page is from another origin. */
function parentFrame(): Element | null {
  try {
    return window.frameElement;
  } catch {
    return null;
  }
}

/**
 * Copies HA's --safe-area-inset-* values onto this document. They are read from the iframe element,
 * which inherits them from wherever HA defined them above it. Without a parent frame (the kiosk
 * browser, a phone browser, dev server) nothing is copied and env() alone applies.
 */
export function syncSafeAreaInsets(frame: Element | null = parentFrame(), root: HTMLElement = document.documentElement): void {
  if (!frame) return;
  const inherited = getComputedStyle(frame);
  for (const side of SIDES) {
    const name = `--safe-area-inset-${side}`;
    const value = inherited.getPropertyValue(name).trim();
    if (value) root.style.setProperty(name, value);
    else root.style.removeProperty(name);
  }
}

/**
 * Syncs now, again shortly after load (HA's app may set the values a moment after the page starts),
 * and whenever the screen changes: rotation, resizing, coming back to the app.
 */
export function watchSafeAreaInsets(): void {
  const sync = () => syncSafeAreaInsets();
  sync();
  for (const delay of [300, 1500]) window.setTimeout(sync, delay);
  window.addEventListener("resize", sync);
  window.addEventListener("orientationchange", sync);
  window.addEventListener("pageshow", sync);
  window.addEventListener("focus", sync);
  document.addEventListener("visibilitychange", sync);
}
