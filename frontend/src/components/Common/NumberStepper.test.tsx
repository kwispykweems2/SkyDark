import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import NumberStepper from "./NumberStepper";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function Harness(props: { start: number; min: number; max: number; step?: number; unit?: string; onChange?: (n: number) => void }) {
  const [value, setValue] = useState(props.start);
  return (
    <NumberStepper
      aria-label="Timeout"
      value={value}
      min={props.min}
      max={props.max}
      step={props.step}
      unit={props.unit}
      onChange={(n) => {
        setValue(n);
        props.onChange?.(n);
      }}
    />
  );
}

const spin = () => screen.getByRole("spinbutton", { name: "Timeout" });
const plus = () => screen.getByRole("button", { name: "Increase Timeout" }) as HTMLButtonElement;
const minus = () => screen.getByRole("button", { name: "Decrease Timeout" }) as HTMLButtonElement;
const now = () => Number(spin().getAttribute("aria-valuenow"));

describe("NumberStepper", () => {
  it("shows the value and unit, and describes its range", () => {
    render(<Harness start={5} min={1} max={60} unit="min" />);
    expect(spin().textContent).toBe("5min");
    expect(spin().getAttribute("aria-valuetext")).toBe("5 min");
    expect(spin().getAttribute("aria-valuemin")).toBe("1");
    expect(spin().getAttribute("aria-valuemax")).toBe("60");
  });

  it("steps by one tap on + and −, using the step size", () => {
    render(<Harness start={500} min={200} max={2000} step={100} />);
    fireEvent.pointerDown(plus());
    fireEvent.pointerUp(plus());
    expect(now()).toBe(600);
    fireEvent.pointerDown(minus());
    fireEvent.pointerUp(minus());
    fireEvent.pointerDown(minus());
    fireEvent.pointerUp(minus());
    expect(now()).toBe(400);
  });

  it("disables the button at each end and never goes past the limits", () => {
    render(<Harness start={1} min={1} max={2} />);
    expect(minus().disabled).toBe(true);
    fireEvent.pointerDown(plus());
    fireEvent.pointerUp(plus());
    expect(now()).toBe(2);
    expect(plus().disabled).toBe(true);
  });

  it("keeps stepping while a button is held, and stops when released", () => {
    vi.useFakeTimers();
    render(<Harness start={10} min={1} max={120} />);
    fireEvent.pointerDown(plus());
    expect(now()).toBe(11); // immediately
    act(() => vi.advanceTimersByTime(300));
    expect(now()).toBe(11); // still waiting out the hold delay
    act(() => vi.advanceTimersByTime(100 + 90 * 3));
    expect(now()).toBe(14); // then repeating
    fireEvent.pointerUp(plus());
    act(() => vi.advanceTimersByTime(2000));
    expect(now()).toBe(14);
  });

  it("speeds up on a long hold and stops at the limit", () => {
    vi.useFakeTimers();
    render(<Harness start={1} min={1} max={120} />);
    fireEvent.pointerDown(plus());
    act(() => vi.advanceTimersByTime(400 + 90 * 18));
    const slow = now();
    expect(slow).toBeLessThan(25);
    act(() => vi.advanceTimersByTime(90 * 4));
    expect(now() - slow).toBeGreaterThan(4); // more than one per tick now
    act(() => vi.advanceTimersByTime(10000));
    expect(now()).toBe(120);
    expect(plus().disabled).toBe(true);
  });

  it("works from the keyboard: a button press, arrow keys, Home and End", () => {
    render(<Harness start={5} min={1} max={60} />);
    fireEvent.click(plus()); // a click with no pointer behind it is the keyboard
    expect(now()).toBe(6);
    fireEvent.keyDown(spin(), { key: "ArrowDown" });
    fireEvent.keyDown(spin(), { key: "ArrowDown" });
    expect(now()).toBe(4);
    fireEvent.keyDown(spin(), { key: "PageUp" });
    expect(now()).toBe(14);
    fireEvent.keyDown(spin(), { key: "End" });
    expect(now()).toBe(60);
    fireEvent.keyDown(spin(), { key: "Home" });
    expect(now()).toBe(1);
  });

  it("does not double-step when a mouse or finger click follows the press", () => {
    render(<Harness start={5} min={1} max={60} />);
    fireEvent.pointerDown(plus());
    fireEvent.pointerUp(plus());
    fireEvent.click(plus(), { detail: 1 });
    expect(now()).toBe(6);
  });

  it("ignores everything when disabled", () => {
    const onChange = vi.fn();
    render(<NumberStepper aria-label="Timeout" value={5} min={1} max={60} onChange={onChange} disabled />);
    fireEvent.pointerDown(plus());
    fireEvent.keyDown(spin(), { key: "ArrowUp" });
    expect(onChange).not.toHaveBeenCalled();
  });
});
