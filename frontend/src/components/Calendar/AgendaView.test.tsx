import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import AgendaView from "./AgendaView";
import type { CalendarEvent, FamilyMember } from "../../types/calendar";

afterEach(cleanup);

const members: FamilyMember[] = [
  { id: "navy", name: "Navy", color: "#1E3A8A" },
  { id: "pastel", name: "Pastel", color: "#FFF4D4" },
];
const start = new Date(2026, 11, 14); // Monday
const at = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m);
const ev = (id: string, title: string, from: Date, to?: Date, extra: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id,
  title,
  start_time: from.toISOString(),
  end_time: to?.toISOString(),
  ...extra,
});

/** Normalizes a CSS color the way the DOM does, so "#1E3A8A" compares equal to "rgb(30, 58, 138)". */
const rgb = (color: string) => {
  const el = document.createElement("div");
  el.style.color = color;
  return el.style.color;
};
const row = (title: string) => screen.getByText(title).closest("button") as HTMLButtonElement;

describe("Agenda assignee colors", () => {
  it("fills a row with its assignee's color", () => {
    render(<AgendaView currentDate={start} familyMembers={members} events={[ev("e1", "Dentist", at(14, 10), at(14, 11), { calendar_id: ["navy"] })]} />);
    const r = row("Dentist");
    expect(r.style.backgroundColor).toBe(rgb("#1E3A8A"));
    expect(r.style.borderLeft).toContain(rgb("#1E3A8A"));
  });

  it("uses text that reads on the color: white on dark, dark on light", () => {
    render(
      <AgendaView
        currentDate={start}
        familyMembers={members}
        events={[
          ev("e1", "Dark one", at(14, 10), at(14, 11), { calendar_id: ["navy"] }),
          ev("e2", "Light one", at(14, 12), at(14, 13), { calendar_id: ["pastel"] }),
        ]}
      />
    );
    expect(screen.getByText("Dark one").style.color).toBe(rgb("#FFFFFF"));
    expect(screen.getByText("Light one").style.color).toBe(rgb("#2B3A4A"));
  });

  it("uses the first assignee's color under the stripes for a row with several assignees", () => {
    // The stripes are an SVG data URL, which jsdom's CSS parser drops, so only the solid color under them is visible here;
    // the stripe style itself is covered in EventBlockText.test.tsx.
    render(<AgendaView currentDate={start} familyMembers={members} events={[ev("e1", "Dinner", at(14, 18), at(14, 19), { calendar_id: ["navy", "pastel"] })]} />);
    expect(row("Dinner").style.backgroundColor).toBe(rgb("#1E3A8A"));
  });

  it("falls back to the default event color without an assignee", () => {
    render(<AgendaView currentDate={start} familyMembers={members} events={[ev("e1", "Errand", at(14, 9), at(14, 10))]} />);
    expect(row("Errand").style.backgroundColor).toBe(rgb("#C8E6F5"));
  });
});

describe("Agenda days", () => {
  it("lists seven days from the current date, with the start time or All day", () => {
    render(
      <AgendaView
        currentDate={start}
        familyMembers={members}
        events={[
          ev("e1", "Dentist", at(14, 15, 15), at(14, 16)),
          ev("e2", "Holiday", at(15, 0), new Date(2026, 11, 15, 23, 59, 59), { all_day: true }),
        ]}
      />
    );
    expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(7);
    expect(screen.getByRole("heading", { level: 3, name: "Monday, Dec 14" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 3, name: "Sunday, Dec 20" })).toBeTruthy();
    screen.getByText("3:15 PM");
    screen.getByText("All day");
  });

  it("shows a multi-day event on each day it covers, but not the day after it ends at midnight", () => {
    render(<AgendaView currentDate={start} familyMembers={members} events={[ev("e1", "Trip", at(14, 22), at(16, 0))]} />);
    const inDay = (name: string) => within(screen.getByRole("region", { name })).queryByText("Trip");
    expect(inDay("Monday, December 14")).not.toBeNull();
    expect(inDay("Tuesday, December 15")).not.toBeNull();
    expect(inDay("Wednesday, December 16")).toBeNull();
  });

  it("says when a day has nothing", () => {
    render(<AgendaView currentDate={start} familyMembers={members} events={[]} />);
    expect(screen.getAllByText("No events")).toHaveLength(7);
  });

  it("opens an event when its row is tapped", () => {
    const onEventClick = vi.fn();
    const event = ev("e1", "Dentist", at(14, 10), at(14, 11));
    render(<AgendaView currentDate={start} familyMembers={members} events={[event]} onEventClick={onEventClick} />);
    fireEvent.click(row("Dentist"));
    expect(onEventClick).toHaveBeenCalledWith(event);
  });
});
