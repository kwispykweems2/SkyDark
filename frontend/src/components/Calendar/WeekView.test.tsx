import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import WeekView from "./WeekView";
import type { CalendarEvent, FamilyMember } from "../../types/calendar";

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
  it("starts a one-hour event centered on the tapped day and time", () => {
    const onEmptySlotClick = vi.fn();
    const { container } = render(
      <WeekView currentDate={monday} events={[]} familyMembers={[]} onEmptySlotClick={onEmptySlotClick} />
    );
    expect(columns(container)).toHaveLength(7);
    fireEvent.click(columns(container)[2], { clientY: 50 }); // 2:30 on Tuesday: the event starts at 2:00
    fireEvent.click(columns(container)[0], { clientY: 40 }); // 2:00 on Sunday: the event starts at 1:30
    const [tuesday, sunday]: Date[] = onEmptySlotClick.mock.calls.map((c) => c[0]);
    expect([tuesday.getMonth(), tuesday.getDate(), tuesday.getHours(), tuesday.getMinutes()]).toEqual([11, 15, 2, 0]);
    expect([sunday.getDate(), sunday.getHours(), sunday.getMinutes()]).toEqual([13, 1, 30]);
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

describe("Multi-day events in the week view", () => {
  // Mon Dec 14 10 PM to Wed Dec 16 8 AM.
  const trip: CalendarEvent = {
    id: "trip",
    title: "Trip",
    start_time: new Date(2026, 11, 14, 22, 0).toISOString(),
    end_time: new Date(2026, 11, 16, 8, 0).toISOString(),
  };

  it("appears in each day's column, with its start time only on the first", () => {
    const { container } = render(<WeekView currentDate={monday} events={[trip]} familyMembers={[]} />);
    const blocks = columns(container).map((c) => c.querySelector<HTMLElement>("[data-calendar-event]"));
    // Sun .. Sat: Monday, Tuesday and Wednesday only.
    expect(blocks.map((b) => b !== null)).toEqual([false, true, true, true, false, false, false]);
    expect([blocks[1]!.style.top, blocks[1]!.style.height]).toEqual(["440px", "40px"]);
    expect([blocks[2]!.style.top, blocks[2]!.style.height]).toEqual(["0px", "480px"]);
    expect([blocks[3]!.style.top, blocks[3]!.style.height]).toEqual(["0px", "160px"]);
    expect(screen.getAllByText("10:00 PM")).toHaveLength(1);
    expect(screen.getAllByText("Continued")).toHaveLength(2);
  });

  it("lists an all-day event under each of its days", () => {
    const retreat: CalendarEvent = {
      id: "retreat",
      title: "Retreat",
      all_day: true,
      start_time: new Date(2026, 11, 14).toISOString(),
      end_time: new Date(2026, 11, 16, 23, 59, 59).toISOString(),
    };
    render(<WeekView currentDate={monday} events={[retreat]} familyMembers={[]} />);
    expect(screen.getAllByText("Retreat")).toHaveLength(3);
  });
});

describe("Week view all-day chips with striped colors", () => {
  const members: FamilyMember[] = [
    { id: "navy", name: "Navy", color: "#1E3A8A" },
    { id: "pastel", name: "Pastel", color: "#FFF4D4" },
  ];
  const retreat = (ids: string[]): CalendarEvent => ({
    id: "e2",
    title: "Retreat",
    all_day: true,
    start_time: new Date(2026, 11, 14).toISOString(),
    end_time: new Date(2026, 11, 14, 23, 59, 59).toISOString(),
    calendar_id: ids,
  });

  it("backs the text with a light chip when the stripes mix light and dark colors", () => {
    render(<WeekView currentDate={monday} events={[retreat(["navy", "pastel"])]} familyMembers={members} />);
    expect(screen.getByText("Retreat").style.backgroundColor).toContain("255, 255, 255");
  });

  it("keeps a single-color chip's text plain", () => {
    render(<WeekView currentDate={monday} events={[retreat(["navy"])]} familyMembers={members} />);
    expect(screen.getByText("Retreat").style.backgroundColor).toBe("");
  });
});

describe("Week view event text on a phone", () => {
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
    const { container } = render(<WeekView currentDate={monday} events={[{ ...hourAndThreeQuarters, start_time: new Date(2026, 11, 15, 10, 0).toISOString(), end_time: new Date(2026, 11, 15, 11, 45).toISOString() }]} familyMembers={[]} />);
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
    render(<WeekView currentDate={monday} events={[{ ...hourAndThreeQuarters, start_time: new Date(2026, 11, 15, 10, 0).toISOString(), end_time: new Date(2026, 11, 15, 11, 45).toISOString() }]} familyMembers={[]} />);
    expect(screen.getByText("Dentist").className).toContain("text-sm");
  });
});

describe("Week view short events on a phone", () => {
  // 10:00 - 10:15 is a quarter hour: much shorter than the two lines of text it needs.
  const quarterHour: CalendarEvent = {
    id: "e8",
    title: "Haircut",
    start_time: new Date(2026, 11, 15, 10, 0).toISOString(),
    end_time: new Date(2026, 11, 15, 10, 15).toISOString(),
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
    const { container } = render(<WeekView currentDate={monday} events={[quarterHour]} familyMembers={[]} />);
    const block = container.querySelector("[data-calendar-event]") as HTMLElement;
    expect(block.style.height).toBe("30px");
    expect(screen.getByText("Haircut").tagName).toBe("DIV");
    expect(screen.getByText("10:00 AM").tagName).toBe("DIV");
  });

  it("keep the regular minimum height and layout on larger screens", () => {
    setPhone(false);
    const { container } = render(<WeekView currentDate={monday} events={[quarterHour]} familyMembers={[]} />);
    expect((container.querySelector("[data-calendar-event]") as HTMLElement).style.height).toBe("28px");
    expect(screen.getByText("Haircut").tagName).toBe("SPAN");
  });
});
