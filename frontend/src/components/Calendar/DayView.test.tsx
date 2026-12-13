import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import DayView from "./DayView";
import MonthView from "./MonthView";
import type { CalendarEvent } from "../../types/calendar";

vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
afterEach(cleanup);

const day = new Date(2026, 11, 14, 0, 0, 0, 0);

describe("Day view tap to add", () => {
  it("reports the start of the tapped 30-minute slot", () => {
    const onEmptySlotClick = vi.fn();
    const { container } = render(
      <DayView currentDate={day} events={[]} familyMembers={[]} onEmptySlotClick={onEmptySlotClick} />
    );
    const grid = container.querySelector(".flex-1.relative") as HTMLElement;
    // jsdom has no layout, so the default 240px / 12 visible hours = 20px per hour; rects are zero-based.
    // y = 10h20m -> 207px -> slot starts at 10:00 ; y = 10h40m -> 213px -> 10:30
    fireEvent.click(grid, { clientY: 207 });
    fireEvent.click(grid, { clientY: 213 });
    expect(onEmptySlotClick).toHaveBeenCalledTimes(2);
    const first: Date = onEmptySlotClick.mock.calls[0][0];
    const second: Date = onEmptySlotClick.mock.calls[1][0];
    expect([first.getFullYear(), first.getMonth(), first.getDate(), first.getHours(), first.getMinutes()]).toEqual([2026, 11, 14, 10, 0]);
    expect([second.getHours(), second.getMinutes()]).toEqual([10, 30]);
  });

  it("tapping an existing event edits it instead of adding", () => {
    const onEmptySlotClick = vi.fn(), onEventClick = vi.fn();
    const ev: CalendarEvent = { id: "e1", title: "Dentist", start_time: new Date(2026, 11, 14, 10, 0).toISOString(), end_time: new Date(2026, 11, 14, 11, 0).toISOString() };
    render(<DayView currentDate={day} events={[ev]} familyMembers={[]} onEventClick={onEventClick} onEmptySlotClick={onEmptySlotClick} />);
    fireEvent.click(screen.getAllByText("Dentist")[0]);
    expect(onEventClick).toHaveBeenCalledWith(ev);
    expect(onEmptySlotClick).not.toHaveBeenCalled();
  });
});

describe("Day view events", () => {
  const long: CalendarEvent = {
    id: "e2",
    title: "Workshop",
    start_time: new Date(2026, 11, 14, 10, 0).toISOString(),
    end_time: new Date(2026, 11, 14, 14, 0).toISOString(),
    location: "Office",
    description: "Bring slides\nsecond line",
  };

  it("shows the start time, location and one line of the description, not the end time", () => {
    render(<DayView currentDate={day} events={[long]} familyMembers={[]} />);
    screen.getByText("Workshop");
    screen.getByText("10:00 AM");
    screen.getByText("Office");
    screen.getByText("Bring slides");
    expect(screen.queryByText("second line")).toBeNull();
    expect(screen.queryByText(/2:00 PM/)).toBeNull();
  });

  it("is a single midnight-to-midnight day, so scrolling stops at the ends", () => {
    const { container } = render(<DayView currentDate={day} events={[]} familyMembers={[]} />);
    expect(screen.getAllByText("12 AM")).toHaveLength(1);
    expect(screen.getAllByText("11 PM")).toHaveLength(1);
    expect(container.querySelectorAll(".flex-1.relative")).toHaveLength(1);
  });
});

describe("Month view tap", () => {
  it("opens the day view when anywhere in a day cell is tapped", () => {
    const onDateClick = vi.fn();
    render(<MonthView currentDate={day} events={[]} familyMembers={[]} onDateClick={onDateClick} />);
    const cell = screen.getByRole("button", { name: "Monday, December 14, 2026" }).parentElement as HTMLElement;
    fireEvent.click(cell);
    expect(onDateClick).toHaveBeenCalledTimes(1);
    expect(onDateClick.mock.calls[0][0].getDate()).toBe(14);
  });

  it("does not double-fire when the date number is tapped", () => {
    const onDateClick = vi.fn();
    render(<MonthView currentDate={day} events={[]} familyMembers={[]} onDateClick={onDateClick} />);
    fireEvent.click(screen.getByRole("button", { name: "Monday, December 14, 2026" }));
    expect(onDateClick).toHaveBeenCalledTimes(1);
  });

  it("tapping an event chip does not open the day view", () => {
    const onDateClick = vi.fn(), onEventClick = vi.fn();
    const ev: CalendarEvent = { id: "e1", title: "Dentist", start_time: new Date(2026, 11, 14, 10, 0).toISOString() };
    render(<MonthView currentDate={day} events={[ev]} familyMembers={[]} onDateClick={onDateClick} onEventClick={onEventClick} />);
    fireEvent.click(screen.getByTitle("Dentist"));
    expect(onEventClick).toHaveBeenCalledOnce();
    expect(onDateClick).not.toHaveBeenCalled();
  });
});
