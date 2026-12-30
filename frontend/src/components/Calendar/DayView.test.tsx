import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import DayView from "./DayView";
import MonthView from "./MonthView";
import type { CalendarEvent, FamilyMember } from "../../types/calendar";

vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
afterEach(cleanup);

const day = new Date(2026, 11, 14, 0, 0, 0, 0);

describe("Day view tap to add", () => {
  it("centers the new one-hour event on the tapped point", () => {
    const onEmptySlotClick = vi.fn();
    const { container } = render(
      <DayView currentDate={day} events={[]} familyMembers={[]} onEmptySlotClick={onEmptySlotClick} />
    );
    const grid = container.querySelector(".flex-1.relative") as HTMLElement;
    // jsdom has no layout, so the default 240px / 12 visible hours = 20px per hour; rects are zero-based.
    // A tap at 2:30 starts the event at 2:00 (it runs 2:00 - 3:00); a tap at 2:00 starts it at 1:30.
    fireEvent.click(grid, { clientY: 50 }); // 2:30
    fireEvent.click(grid, { clientY: 40 }); // 2:00
    expect(onEmptySlotClick).toHaveBeenCalledTimes(2);
    const first: Date = onEmptySlotClick.mock.calls[0][0];
    const second: Date = onEmptySlotClick.mock.calls[1][0];
    expect([first.getFullYear(), first.getMonth(), first.getDate(), first.getHours(), first.getMinutes()]).toEqual([2026, 11, 14, 2, 0]);
    expect([second.getHours(), second.getMinutes()]).toEqual([1, 30]);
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

describe("Multi-day events in the day view", () => {
  // Mon Dec 14 10 PM to Wed Dec 16 8 AM. 20px per hour in jsdom.
  const trip: CalendarEvent = {
    id: "trip",
    title: "Trip",
    start_time: new Date(2026, 11, 14, 22, 0).toISOString(),
    end_time: new Date(2026, 11, 16, 8, 0).toISOString(),
  };
  const block = (container: HTMLElement) => container.querySelector("[data-calendar-event]") as HTMLElement | null;

  it("starts at the event's time on its first day and runs to midnight", () => {
    const { container } = render(<DayView currentDate={new Date(2026, 11, 14)} events={[trip]} familyMembers={[]} />);
    expect([block(container)!.style.top, block(container)!.style.height]).toEqual(["440px", "40px"]);
    screen.getByText("10:00 PM");
  });

  it("fills the whole day in the middle of the event, and says it continues", () => {
    const { container } = render(<DayView currentDate={new Date(2026, 11, 15)} events={[trip]} familyMembers={[]} />);
    expect([block(container)!.style.top, block(container)!.style.height]).toEqual(["0px", "480px"]);
    screen.getByText("Trip");
    screen.getByText("Continued");
    expect(screen.queryByText("10:00 PM")).toBeNull();
  });

  it("ends at the event's end time on its last day", () => {
    const { container } = render(<DayView currentDate={new Date(2026, 11, 16)} events={[trip]} familyMembers={[]} />);
    expect([block(container)!.style.top, block(container)!.style.height]).toEqual(["0px", "160px"]);
  });

  it("is not shown the day before or after", () => {
    for (const d of [13, 17]) {
      const { container, unmount } = render(<DayView currentDate={new Date(2026, 11, d)} events={[trip]} familyMembers={[]} />);
      expect(block(container)).toBeNull();
      unmount();
    }
  });

  it("lists an all-day event on each of its days", () => {
    const retreat: CalendarEvent = {
      id: "retreat",
      title: "Retreat",
      all_day: true,
      start_time: new Date(2026, 11, 14).toISOString(),
      end_time: new Date(2026, 11, 16, 23, 59, 59).toISOString(),
    };
    for (const d of [14, 15, 16]) {
      const { unmount } = render(<DayView currentDate={new Date(2026, 11, d)} events={[retreat]} familyMembers={[]} />);
      screen.getByText("Retreat");
      unmount();
    }
    render(<DayView currentDate={new Date(2026, 11, 17)} events={[retreat]} familyMembers={[]} />);
    expect(screen.queryByText("Retreat")).toBeNull();
  });
});

/** Members whose colors need different text colors (white on navy, dark on pastel), plus two that agree. */
const stripeMembers: FamilyMember[] = [
  { id: "navy", name: "Navy", color: "#1E3A8A" },
  { id: "pastel", name: "Pastel", color: "#FFF4D4" },
  { id: "forest", name: "Forest", color: "#064E3B" },
];
const backing = (el: HTMLElement) => el.style.backgroundColor;

describe("Striped events keep their text readable in every view", () => {
  const dinner = (ids: string[]): CalendarEvent => ({
    id: "e1",
    title: "Dinner",
    start_time: new Date(2026, 11, 14, 18, 0).toISOString(),
    end_time: new Date(2026, 11, 14, 19, 0).toISOString(),
    calendar_id: ids,
  });
  const retreat = (ids: string[]): CalendarEvent => ({
    id: "e2",
    title: "Retreat",
    all_day: true,
    start_time: new Date(2026, 11, 14).toISOString(),
    end_time: new Date(2026, 11, 14, 23, 59, 59).toISOString(),
    calendar_id: ids,
  });

  it("puts a light backing behind the text of a month chip when the stripes mix light and dark colors", () => {
    render(<MonthView currentDate={day} events={[dinner(["navy", "pastel"])]} familyMembers={stripeMembers} />);
    expect(backing(screen.getByText("Dinner"))).toContain("255, 255, 255");
  });

  it("leaves the month chip text plain when one text color reads on every stripe, or there is one color", () => {
    const { unmount } = render(<MonthView currentDate={day} events={[dinner(["navy", "forest"])]} familyMembers={stripeMembers} />);
    expect(backing(screen.getByText("Dinner"))).toBe("");
    unmount();
    render(<MonthView currentDate={day} events={[dinner(["navy"])]} familyMembers={stripeMembers} />);
    expect(backing(screen.getByText("Dinner"))).toBe("");
  });

  it("does the same for an all-day event in the day view", () => {
    render(<DayView currentDate={day} events={[retreat(["navy", "pastel"])]} familyMembers={stripeMembers} />);
    expect(backing(screen.getByText("Retreat"))).toContain("255, 255, 255");
  });
});

describe("Month view event chips", () => {
  const ev = (n: number): CalendarEvent => ({
    id: `e${n}`,
    title: `Event ${n}`,
    start_time: new Date(2026, 11, 14, 8 + n, 0).toISOString(),
  });

  it("are as short as the text on phones, and exempt from the 44px touch minimum", () => {
    render(<MonthView currentDate={day} events={[ev(1)]} familyMembers={[]} />);
    const chip = screen.getByTitle("Event 1");
    // Without this marker the global (pointer: coarse) rule makes every button at least 44px tall.
    expect(chip.hasAttribute("data-calendar-event")).toBe(true);
    expect(chip.className).toContain("min-h-0");
    expect(chip.className).toContain("sm:min-h-[24px]");
    expect(chip.className).toContain("py-px");
    expect(chip.className).toContain("leading-[13px]");
  });

  it("use a smaller font and less padding on phones, and give the title room", () => {
    render(<MonthView currentDate={day} events={[ev(1)]} familyMembers={[]} />);
    const chip = screen.getByTitle("Event 1");
    expect(chip.className).toContain("text-[11px]");
    expect(chip.className).toContain("sm:text-xs");
    expect(chip.className).toContain("px-0.5");
    expect(chip.className).toContain("sm:px-2");
    expect(chip.className).toContain("border-l-2");
    expect(chip.style.borderLeftColor).not.toBe("");
  });

  it("clip a long title on phones instead of ending it with an ellipsis", () => {
    render(<MonthView currentDate={day} events={[ev(1)]} familyMembers={[]} />);
    for (const el of [screen.getByTitle("Event 1"), screen.getByText("Event 1")]) {
      expect(el.className).toContain("text-clip");
      expect(el.className).toContain("sm:text-ellipsis"); // wider screens keep it
      expect(el.className.split(/\s+/)).not.toContain("truncate"); // truncate always adds the ellipsis
    }
  });

  it("keeps the +N more line compact too", () => {
    render(<MonthView currentDate={day} events={[ev(1), ev(2), ev(3), ev(4)]} familyMembers={[]} />);
    const more = screen.getByText("+1 more");
    expect(more.hasAttribute("data-calendar-event")).toBe(true);
    expect(more.className).toContain("text-[10px]");
    expect(more.className).toContain("py-0");
  });
});

describe("Month view multi-day events", () => {
  it("shows an event on each day it covers, but not the day after it ends at midnight", () => {
    const trip: CalendarEvent = {
      id: "trip",
      title: "Trip",
      start_time: new Date(2026, 11, 14, 22, 0).toISOString(),
      end_time: new Date(2026, 11, 16, 0, 0).toISOString(),
    };
    render(<MonthView currentDate={day} events={[trip]} familyMembers={[]} />);
    const cell = (name: string) => screen.getByRole("button", { name }).parentElement as HTMLElement;
    expect(within(cell("Monday, December 14, 2026")).queryByTitle("Trip")).not.toBeNull();
    expect(within(cell("Tuesday, December 15, 2026")).queryByTitle("Trip")).not.toBeNull();
    expect(within(cell("Wednesday, December 16, 2026")).queryByTitle("Trip")).toBeNull();
  });
});

describe("Day view hour grid", () => {
  it("draws each hour line at its hour and centers the labels on them", () => {
    const { container } = render(<DayView currentDate={day} events={[]} familyMembers={[]} />);
    const grid = container.querySelector(".flex-1.relative") as HTMLElement;
    const tops = Array.from(grid.querySelectorAll<HTMLElement>(".border-t")).map((line) => line.style.top);
    expect(tops).toEqual(Array.from({ length: 23 }, (_, i) => `${(i + 1) * 20}px`));
    const label = screen.getByText("1 PM");
    expect(label.style.top).toBe("260px");
    expect(label.className).toContain("-translate-y-1/2");
  });
});

describe("Highlight of the event being added", () => {
  const draft = { start: new Date(2026, 11, 14, 10, 30), end: new Date(2026, 11, 14, 11, 30) };

  it("marks the time in the day view", () => {
    const { container } = render(<DayView currentDate={day} events={[]} familyMembers={[]} draftRange={draft} />);
    const mark = container.querySelector("[data-draft-highlight]") as HTMLElement;
    // 20px per hour in jsdom: 10:30 is 210px down and one hour is 20px tall.
    expect([mark.style.top, mark.style.height]).toEqual(["210px", "20px"]);
  });

  it("does not mark a different day", () => {
    const other = new Date(2026, 11, 20);
    const { container } = render(<DayView currentDate={other} events={[]} familyMembers={[]} draftRange={draft} />);
    expect(container.querySelector("[data-draft-highlight]")).toBeNull();
  });

  it("marks every day cell the range covers in the month view", () => {
    const range = { start: new Date(2026, 11, 14, 10, 0), end: new Date(2026, 11, 15, 12, 0) };
    render(<MonthView currentDate={day} events={[]} familyMembers={[]} draftRange={range} />);
    const cell = (name: string) => screen.getByRole("button", { name }).parentElement as HTMLElement;
    expect(cell("Monday, December 14, 2026").hasAttribute("data-draft-highlight")).toBe(true);
    expect(cell("Tuesday, December 15, 2026").hasAttribute("data-draft-highlight")).toBe(true);
    expect(cell("Wednesday, December 16, 2026").hasAttribute("data-draft-highlight")).toBe(false);
  });
});

describe("Month view height", () => {
  it("shares the available height between the weeks, keeping each day at least 100px", () => {
    const { container } = render(<MonthView currentDate={day} events={[]} familyMembers={[]} />);
    const grid = container.firstChild as HTMLElement;
    expect(grid.className).toContain("flex-1");
    // December 2026 spans five weeks: a header row, then five equal rows.
    expect(grid.getAttribute("style")).toContain("grid-template-rows: auto repeat(5, 1fr)");
    const cell = screen.getByRole("button", { name: "Monday, December 14, 2026" }).parentElement as HTMLElement;
    expect(cell.className).toContain("min-h-[100px]");
  });

  it("uses six rows for a month that spans six weeks", () => {
    // May 2026 starts on a Friday and ends on a Sunday: six weeks.
    const { container } = render(<MonthView currentDate={new Date(2026, 4, 15)} events={[]} familyMembers={[]} />);
    expect((container.firstChild as HTMLElement).getAttribute("style")).toContain("repeat(6, 1fr)");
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

describe("Day view event text on a phone", () => {
  // 10:00 - 11:45 is 35px tall in jsdom (20px per hour): room for two lines at phone text sizes, not at regular sizes.
  const hourAndThreeQuarters: CalendarEvent = {
    id: "e9",
    title: "Dentist",
    start_time: new Date(2026, 11, 14, 10, 0).toISOString(),
    end_time: new Date(2026, 11, 14, 11, 45).toISOString(),
  };
  const setPhone = (isPhone: boolean) => {
    window.matchMedia = ((query: string) => ({
      matches: isPhone && query === "(max-width: 639px)",
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia;
  };
  afterEach(() => {
    delete (window as { matchMedia?: unknown }).matchMedia;
  });

  it("puts the title and the time on separate lines, in smaller text with tighter padding", () => {
    setPhone(true);
    const { container } = render(<DayView currentDate={day} events={[hourAndThreeQuarters]} familyMembers={[]} />);
    const title = screen.getByText("Dentist");
    expect(title.tagName).toBe("DIV");
    expect(title.className).toContain("text-[13px]");
    expect(screen.getByText("10:00 AM").tagName).toBe("DIV");
    const block = container.querySelector("[data-calendar-event]") as HTMLElement;
    expect(block.className).toContain("px-[3px]");
    expect(block.className).toContain("border-l-2");
    expect(block.className).toContain("left-px");
  });

  it("keeps the regular text sizes on larger screens", () => {
    setPhone(false);
    render(<DayView currentDate={day} events={[hourAndThreeQuarters]} familyMembers={[]} />);
    expect(screen.getByText("Dentist").className).toContain("text-sm");
  });
});

describe("Day view short events on a phone", () => {
  // 10:00 - 10:15 is a quarter hour: much shorter than the two lines of text it needs.
  const quarterHour: CalendarEvent = {
    id: "e8",
    title: "Haircut",
    start_time: new Date(2026, 11, 14, 10, 0).toISOString(),
    end_time: new Date(2026, 11, 14, 10, 15).toISOString(),
  };
  const setPhone = (isPhone: boolean) => {
    window.matchMedia = ((query: string) => ({
      matches: isPhone && query === "(max-width: 639px)",
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia;
  };
  afterEach(() => {
    delete (window as { matchMedia?: unknown }).matchMedia;
  });

  it("are drawn tall enough for the title and the time on separate lines", () => {
    setPhone(true);
    const { container } = render(<DayView currentDate={day} events={[quarterHour]} familyMembers={[]} />);
    const block = container.querySelector("[data-calendar-event]") as HTMLElement;
    expect(block.style.height).toBe("30px");
    expect(screen.getByText("Haircut").tagName).toBe("DIV");
    expect(screen.getByText("10:00 AM").tagName).toBe("DIV");
  });

  it("keep the regular minimum height and layout on larger screens", () => {
    setPhone(false);
    const { container } = render(<DayView currentDate={day} events={[quarterHour]} familyMembers={[]} />);
    expect((container.querySelector("[data-calendar-event]") as HTMLElement).style.height).toBe("28px");
    expect(screen.getByText("Haircut").tagName).toBe("SPAN");
  });
});
