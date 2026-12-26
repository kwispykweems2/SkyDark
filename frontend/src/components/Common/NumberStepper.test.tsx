import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import NumberStepper from "./NumberStepper";

beforeEach(() => {
  vi.useFakeTimers();
});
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
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

/** A real tap: press, release, then the browser's click, followed by a pause before the next tap. */
function tap(button: HTMLElement, clickDetail = 1) {
  fireEvent.pointerDown(button);
  fireEvent.pointerUp(button);
  fireEvent.click(button, { detail: clickDetail });
  wait(150);
}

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
    tap(plus());
    expect(now()).toBe(600);
    tap(minus());
    tap(minus());
    expect(now()).toBe(400);
  });

  it("disables the button at each end and never goes past the limits", () => {
    render(<Harness start={1} min={1} max={2} />);
    expect(minus().disabled).toBe(true);
    tap(plus());
    expect(now()).toBe(2);
    expect(plus().disabled).toBe(true);
  });

  // A tap is press, release, then the browser's click. Whatever that click reports (a mouse
  // says detail 1; a touch stack that synthesizes it may say 0), it is one step.
  it.each([0, 1])("a single tap steps exactly once (trailing click detail %i)", (detail) => {
    render(<Harness start={5} min={1} max={60} />);
    tap(plus(), detail);
    expect(now()).toBe(6);
  });

  it("a slow tap (finger down for about 450 ms) still steps exactly once", () => {
    render(<Harness start={5} min={1} max={60} />);
    fireEvent.pointerDown(plus());
    wait(450);
    fireEvent.pointerUp(plus());
    fireEvent.click(plus(), { detail: 0 });
    expect(now()).toBe(6);
  });

  it("works with the touch event order: pointerup, pointerleave, then the click", () => {
    render(<Harness start={5} min={1} max={60} />);
    fireEvent.pointerDown(plus());
    wait(700); // a hold
    fireEvent.pointerUp(plus());
    fireEvent.pointerLeave(plus());
    const afterHold = now();
    fireEvent.click(plus(), { detail: 0 });
    expect(now()).toBe(afterHold); // the click that ends a hold does not add a step
    wait(500);
    tap(plus());
    expect(now()).toBe(afterHold + 1); // and the next tap works normally
  });

  it("two quick separate taps are two steps", () => {
    render(<Harness start={5} min={1} max={60} />);
    tap(plus());
    tap(plus());
    expect(now()).toBe(7);
  });

  it("one tap reported as two clicks at once is still one step", () => {
    render(<Harness start={5} min={1} max={60} />);
    fireEvent.pointerDown(plus());
    fireEvent.pointerUp(plus());
    fireEvent.click(plus(), { detail: 1 });
    fireEvent.click(plus(), { detail: 1 });
    expect(now()).toBe(6);
  });

  it("keeps stepping while a button is held, and stops when released", () => {
    render(<Harness start={10} min={1} max={120} />);
    fireEvent.pointerDown(plus());
    wait(499);
    expect(now()).toBe(10); // still just a press: nothing has happened yet
    wait(1);
    expect(now()).toBe(11); // it is a hold now: first step
    wait(90 * 3);
    expect(now()).toBe(14); // then repeating
    fireEvent.pointerUp(plus());
    fireEvent.click(plus(), { detail: 0 });
    wait(2000);
    expect(now()).toBe(14);
  });

  it("speeds up on a long hold and stops at the limit", () => {
    render(<Harness start={1} min={1} max={120} />);
    fireEvent.pointerDown(plus());
    wait(500 + 90 * 18);
    const slow = now();
    expect(slow).toBeLessThan(25);
    wait(90 * 4);
    expect(now() - slow).toBeGreaterThan(4); // more than one per tick now
    wait(10000);
    expect(now()).toBe(120);
    expect(plus().disabled).toBe(true);
  });

  it("works from the keyboard: a button press, arrow keys, Home and End", () => {
    render(<Harness start={5} min={1} max={60} />);
    fireEvent.click(plus()); // Enter/Space on a focused button is a click with no pointer press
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

  it("ignores everything when disabled", () => {
    const onChange = vi.fn();
    render(<NumberStepper aria-label="Timeout" value={5} min={1} max={60} onChange={onChange} disabled />);
    tap(plus());
    wait(1000);
    fireEvent.keyDown(spin(), { key: "ArrowUp" });
    expect(onChange).not.toHaveBeenCalled();
  });
});
