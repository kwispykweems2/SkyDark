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
