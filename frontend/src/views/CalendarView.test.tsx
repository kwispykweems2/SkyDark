import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

vi.mock("../contexts/AppContext", () => ({
  useAppContext: () => ({
    familyMembers: [],
    isFeatureLocked: () => false,
    verifyPin: () => true,
    addFamilyMember: vi.fn(),
  }),
}));
vi.mock("../contexts/SkydarkDataContext", () => ({ useSkydarkDataContext: () => null }));
import CalendarView from "./CalendarView";

vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 13, 18, 7)); // Sunday, Dec 13, 2026
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function openAddEvent() {
  fireEvent.click(screen.getByRole("button", { name: "Add event" }));
}

function pickStartDate(monthsAhead: number, dayName: string) {
  fireEvent.click(screen.getByRole("button", { name: /^Start date:/ }));
  const dialog = screen.getByRole("dialog", { name: "Start date" });
  for (let i = 0; i < monthsAhead; i++) fireEvent.click(within(dialog).getByRole("button", { name: "Next month" }));
  fireEvent.click(within(dialog).getByRole("button", { name: dayName }));
}

// The calendar's own title is the first heading; dialogs add more after it.
const heading = () => document.querySelector("h2")?.textContent;

describe("Calendar follows the event being added", () => {
  it("jumps to the month of a start date picked in another month", () => {
    render(<CalendarView />);
    expect(heading()).toBe("December 2026");
    openAddEvent();
    pickStartDate(1, "Friday, January 15, 2027");
    expect(heading()).toBe("January 2027");
  });

  it("stays put when the new date is already on screen, and highlights it", () => {
    render(<CalendarView />);
    openAddEvent();
    pickStartDate(0, "Wednesday, December 16, 2026");
    expect(heading()).toBe("December 2026");
    // Exactly one day cell is highlighted: the new start date.
    const marked = Array.from(document.querySelectorAll("[data-draft-highlight]"));
    expect(marked.map((cell) => cell.querySelector("button")?.getAttribute("aria-label"))).toEqual(["Wednesday, December 16, 2026"]);
  });

  it("jumps to the right week in the week view", () => {
    render(<CalendarView />);
    fireEvent.click(screen.getByRole("button", { name: "Calendar view" }));
    fireEvent.click(screen.getByRole("option", { name: "Week" }));
    expect(heading()).toBe("Week of Dec 13");
    openAddEvent();
    pickStartDate(1, "Friday, January 15, 2027");
    expect(heading()).toBe("Week of Jan 15");
  });

  it("jumps to the right day in the day view", () => {
    render(<CalendarView />);
    fireEvent.click(screen.getByRole("button", { name: "Calendar view" }));
    fireEvent.click(screen.getByRole("option", { name: "Day" }));
    openAddEvent();
    pickStartDate(0, "Wednesday, December 16, 2026");
    expect(heading()).toBe("Wednesday, Dec 16");
  });
});

describe("Calendar header on a phone", () => {
  beforeEach(() => {
    // A phone-width viewport: only the max-width query matches.
    window.matchMedia = ((query: string) => ({
      matches: query === "(max-width: 639px)",
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia;
  });
  afterEach(() => {
    delete (window as { matchMedia?: unknown }).matchMedia;
  });

  it("opens on the agenda with the week as a short date range", () => {
    render(<CalendarView />);
    expect(heading()).toBe("Dec 13 – 19");
  });

  it("starts the agenda's date range at the current date, since the agenda lists seven days from it", () => {
    vi.setSystemTime(new Date(2026, 11, 16, 9, 0)); // Wednesday, Dec 16
    render(<CalendarView />);
    expect(heading()).toBe("Dec 16 – 22");
  });

  it("starts the week view's range on Sunday", () => {
    vi.setSystemTime(new Date(2026, 11, 16, 9, 0)); // Wednesday, Dec 16
    render(<CalendarView />);
    fireEvent.click(screen.getByRole("button", { name: "Calendar view" }));
    fireEvent.click(screen.getByRole("option", { name: "Week" }));
    expect(heading()).toBe("Dec 13 – 19");
  });

  it("names the week with both months when it spans two", () => {
    vi.setSystemTime(new Date(2026, 11, 27, 9, 0)); // Sunday, Dec 27: the week runs to Jan 2
    render(<CalendarView />);
    expect(heading()).toBe("Dec 27 – Jan 2");
  });

  it("abbreviates the month and weekday in the month and day views", () => {
    render(<CalendarView />);
    fireEvent.click(screen.getByRole("button", { name: "Calendar view" }));
    fireEvent.click(screen.getByRole("option", { name: "Month" }));
    expect(heading()).toBe("Dec 2026");
    fireEvent.click(screen.getByRole("button", { name: "Calendar view" }));
    fireEvent.click(screen.getByRole("option", { name: "Day" }));
    expect(heading()).toBe("Sun, Dec 13");
  });

  it("keeps the filter button to its icon", () => {
    render(<CalendarView />);
    const label = screen.getByText("Filter");
    expect(label.className).toContain("hidden");
    expect(label.className).toContain("sm:inline");
  });
});
