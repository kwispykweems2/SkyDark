import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AppProvider } from "../contexts/AppContext";
import { PhotosProvider } from "../contexts/PhotosContext";
import { ViewportSimulatorProvider } from "../contexts/ViewportSimulatorContext";
import SettingsView from "./SettingsView";

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function openDisplaySettings() {
  render(
    <MemoryRouter>
      <AppProvider>
        <PhotosProvider>
          <ViewportSimulatorProvider>
            <SettingsView />
          </ViewportSimulatorProvider>
        </PhotosProvider>
      </AppProvider>
    </MemoryRouter>
  );
  fireEvent.click(screen.getAllByRole("button", { name: /^Display$/ })[0]);
  fireEvent.click(screen.getByRole("switch", { name: "Enable photo screen saver" }));
}

const spin = (name: string) => screen.getByRole("spinbutton", { name });
const value = (name: string) => Number(spin(name).getAttribute("aria-valuenow"));
/** A real tap: press, release, then the browser's click (with time passing between taps). */
const tap = (name: string) => {
  const b = screen.getByRole("button", { name });
  fireEvent.pointerDown(b);
  fireEvent.pointerUp(b);
  fireEvent.click(b, { detail: 0 });
  vi.setSystemTime(Date.now() + 200);
};

describe("Settings number pickers", () => {
  it("uses touch steppers instead of native number inputs", () => {
    openDisplaySettings();
    expect(document.querySelector('input[type="number"]')).toBeNull();
    for (const name of ["Start after", "Time between photos", "Transition duration"]) expect(spin(name)).toBeTruthy();
  });

  it("changes the screen saver start time one minute per tap", () => {
    openDisplaySettings();
    const before = value("Start after");
    tap("Increase Start after");
    expect(value("Start after")).toBe(before + 1);
    tap("Decrease Start after");
    tap("Decrease Start after");
    expect(value("Start after")).toBe(before - 1);
  });

  it("changes the transition duration in steps of 100 ms", () => {
    openDisplaySettings();
    const before = value("Transition duration");
    tap("Increase Transition duration");
    expect(value("Transition duration")).toBe(before + 100);
    expect(spin("Transition duration").getAttribute("aria-valuemin")).toBe("200");
    expect(spin("Transition duration").getAttribute("aria-valuemax")).toBe("2000");
  });

  it("limits the time between photos to the chosen unit: 3-60 seconds or 1-10 minutes", () => {
    openDisplaySettings();
    expect(spin("Time between photos").getAttribute("aria-valuetext")).toMatch(/sec$/);
    expect(spin("Time between photos").getAttribute("aria-valuemin")).toBe("3");
    expect(spin("Time between photos").getAttribute("aria-valuemax")).toBe("60");
    fireEvent.change(screen.getByRole("combobox", { name: "Interval unit" }), { target: { value: "minutes" } });
    expect(spin("Time between photos").getAttribute("aria-valuetext")).toMatch(/min$/);
    expect(spin("Time between photos").getAttribute("aria-valuemin")).toBe("1");
    expect(spin("Time between photos").getAttribute("aria-valuemax")).toBe("10");
    const before = value("Time between photos");
    tap("Increase Time between photos");
    expect(value("Time between photos")).toBe(before + 1);
  });
});
