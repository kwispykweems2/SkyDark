import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import WeekView from "./WeekView";
import type { CalendarEvent } from "../../types/calendar";

vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
afterEach(cleanup);

// A week of Sun Dec 13 - Sat Dec 19, 2026. jsdom has no layout, so the grid uses its
// default size: 240px for 12 hours = 20px per hour, and element rects start at 0.
const monday = new Date(2026, 11, 14);
const workshop: CalendarEvent = {
  id: "e1",
  title: "Workshop",
  start_time: new Date(2026, 11, 15, 10, 0).toISOString(),
  end_time: new Date(2026, 11, 15, 14, 0).toISOString(),
};

function columns(container: HTMLElement) {
  return Array.from(container.querySelectorAll<HTMLElement>(".bg-skydark-bg.relative"));
}

describe("Week view tap to add", () => {
  it("reports the day and 30-minute slot that was tapped", () => {
    const onEmptySlotClick = vi.fn();
    const { container } = render(
      <WeekView currentDate={monday} events={[]} familyMembers={[]} onEmptySlotClick={onEmptySlotClick} />
    );
    expect(columns(container)).toHaveLength(7);
    fireEvent.click(columns(container)[2], { clientY: 210 }); // 10.5h -> 10:30 on Tuesday
    fireEvent.click(columns(container)[0], { clientY: 195 }); // 9.75h -> 9:30 on Sunday
    const [tuesday, sunday]: Date[] = onEmptySlotClick.mock.calls.map((c) => c[0]);
    expect([tuesday.getMonth(), tuesday.getDate(), tuesday.getHours(), tuesday.getMinutes()]).toEqual([11, 15, 10, 30]);
    expect([sunday.getDate(), sunday.getHours(), sunday.getMinutes()]).toEqual([13, 9, 30]);
  });

  it("opens an existing event instead of adding one", () => {
    const onEmptySlotClick = vi.fn(), onEventClick = vi.fn();
    render(
      <WeekView currentDate={monday} events={[workshop]} familyMembers={[]} onEventClick={onEventClick} onEmptySlotClick={onEmptySlotClick} />
    );
    fireEvent.click(screen.getByText("Workshop"));
    expect(onEventClick).toHaveBeenCalledWith(workshop);
    expect(onEmptySlotClick).not.toHaveBeenCalled();
  });
});

describe("Week view highlight of the event being added", () => {
  it("marks the time in the right day's column only", () => {
    const draft = { start: new Date(2026, 11, 15, 10, 30), end: new Date(2026, 11, 15, 11, 30) };
    const { container } = render(<WeekView currentDate={monday} events={[]} familyMembers={[]} draftRange={draft} />);
    const marked = columns(container).map((c) => c.querySelector<HTMLElement>("[data-draft-highlight]"));
    expect(marked.map((m) => m !== null)).toEqual([false, false, true, false, false, false, false]);
    expect([marked[2]!.style.top, marked[2]!.style.height]).toEqual(["210px", "20px"]);
  });
});

describe("Week view hour grid", () => {
  it("draws each hour line exactly at its hour, in every column", () => {
    const { container } = render(<WeekView currentDate={monday} events={[]} familyMembers={[]} />);
    for (const column of columns(container)) {
      const tops = Array.from(column.querySelectorAll<HTMLElement>(".border-t")).map((line) => line.style.top);
      // 20px per hour in jsdom: the lines for 1 AM to 11 PM.
      expect(tops).toEqual(Array.from({ length: 23 }, (_, i) => `${(i + 1) * 20}px`));
    }
  });

  it("centers each hour label on its hour line", () => {
    render(<WeekView currentDate={monday} events={[]} familyMembers={[]} />);
    for (const [text, top] of [["12 AM", "0px"], ["1 PM", "260px"], ["11 PM", "460px"]]) {
      const label = screen.getByText(text);
      expect(label.style.top).toBe(top);
      expect(label.className).toContain("-translate-y-1/2");
    }
  });
});
