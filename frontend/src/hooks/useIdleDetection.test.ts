import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useIdleDetection } from "./useIdleDetection";

const fire = (type: string) => act(() => void window.dispatchEvent(new Event(type)));
const wait = () => act(() => void vi.advanceTimersByTime(60_000));

describe("useIdleDetection", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("stays idle through a tap until reset, then goes idle again", () => {
    const { result } = renderHook(() => useIdleDetection(1, true, true));
    wait();
    for (const type of ["touchstart", "mousemove", "mousedown"]) fire(type);
    expect(result.current.isIdle).toBe(true);
    act(() => result.current.reset());
    fire("click");
    expect(result.current.isIdle).toBe(false);
    wait();
    expect(result.current.isIdle).toBe(true);
  });

  it("ends idle on any activity when not held", () => {
    const { result } = renderHook(() => useIdleDetection(1, true));
    wait();
    fire("touchstart");
    expect(result.current.isIdle).toBe(false);
  });
});
