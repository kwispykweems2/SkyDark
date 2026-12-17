import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { syncSafeAreaInsets, watchSafeAreaInsets } from "./safeArea";

const NAME = "--safe-area-inset-bottom";
const root = () => document.documentElement;

afterEach(() => {
  for (const side of ["top", "right", "bottom", "left"]) root().style.removeProperty(`--safe-area-inset-${side}`);
  Reflect.deleteProperty(window, "frameElement");
  vi.useRealTimers();
});

/** A stand-in for the iframe element, as HA's page would style it. */
function frameWith(values: Record<string, string>): HTMLElement {
  const frame = document.createElement("iframe");
  for (const [name, value] of Object.entries(values)) frame.style.setProperty(name, value);
  document.body.appendChild(frame);
  return frame;
}

describe("syncSafeAreaInsets", () => {
  it("copies the insets HA reports into this document", () => {
    syncSafeAreaInsets(frameWith({ [NAME]: "48px", "--safe-area-inset-top": "24px" }));
    expect(root().style.getPropertyValue(NAME)).toBe("48px");
    expect(root().style.getPropertyValue("--safe-area-inset-top")).toBe("24px");
  });

  it("follows a change, and clears an inset that is no longer reported", () => {
    syncSafeAreaInsets(frameWith({ [NAME]: "48px" }));
    syncSafeAreaInsets(frameWith({ [NAME]: "0px" }));
    expect(root().style.getPropertyValue(NAME)).toBe("0px");
    syncSafeAreaInsets(frameWith({}));
    expect(root().style.getPropertyValue(NAME)).toBe("");
  });

  it("does nothing when the app isn't in a frame (kiosk browser, phone browser, dev server)", () => {
    root().style.setProperty(NAME, "12px");
    syncSafeAreaInsets(null);
    expect(root().style.getPropertyValue(NAME)).toBe("12px");
  });
});

describe("watchSafeAreaInsets", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it("syncs at start, shortly after, and whenever the screen changes", () => {
    const frame = frameWith({ [NAME]: "0px" });
    Object.defineProperty(window, "frameElement", { value: frame, configurable: true });
    watchSafeAreaInsets();
    expect(root().style.getPropertyValue(NAME)).toBe("0px");

    // HA's app reports the size a moment after load.
    frame.style.setProperty(NAME, "48px");
    vi.advanceTimersByTime(300);
    expect(root().style.getPropertyValue(NAME)).toBe("48px");

    // Rotating the phone changes it again.
    frame.style.setProperty(NAME, "24px");
    window.dispatchEvent(new Event("resize"));
    expect(root().style.getPropertyValue(NAME)).toBe("24px");
  });
});

describe("bottom spacing", () => {
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      return statSync(path).isDirectory() ? files(path) : [path];
    });

  it("goes through --sk-safe-bottom, because env() alone doesn't work in HA's Android app", () => {
    const offenders = files(join(__dirname, ".."))
      .filter((f) => /\.(tsx?|css)$/.test(f) && !f.endsWith(".test.ts") && !f.endsWith(".test.tsx") && !f.endsWith("index.css") && !f.endsWith("safeArea.ts"))
      .filter((f) => readFileSync(f, "utf8").includes("env(safe-area-inset-bottom"));
    expect(offenders).toEqual([]);
  });

  it("is defined from both env() and the variable HA reports", () => {
    const css = readFileSync(join(__dirname, "..", "index.css"), "utf8");
    expect(css).toContain("--sk-safe-bottom: max(env(safe-area-inset-bottom, 0px), var(--safe-area-inset-bottom, 0px))");
  });
});
