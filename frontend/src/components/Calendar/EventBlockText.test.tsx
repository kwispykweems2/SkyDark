import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import EventBlockText, { rowsThatFit } from "./EventBlockText";
import { getEventTextStyle } from "./EventColorPattern";
import { DARK_TEXT, LIGHT_TEXT } from "../../lib/colors";
import type { CalendarEvent, FamilyMember } from "../../types/calendar";

afterEach(cleanup);

const event: CalendarEvent = {
  id: "e1",
  title: "Dentist",
  start_time: new Date(2026, 11, 14, 15, 15).toISOString(),
  end_time: new Date(2026, 11, 14, 16, 15).toISOString(),
  location: "Main St Clinic",
  description: "Bring insurance card\nAsk about whitening",
};

describe("EventBlockText", () => {
  it("fits more rows as the block gets taller", () => {
    expect([28, 40, 56, 72, 200].map(rowsThatFit)).toEqual([1, 2, 3, 4, 12]);
  });

  it("puts title and start time on one line in a short block", () => {
    render(<EventBlockText event={event} familyMembers={[]} height={28} />);
    screen.getByText("Dentist");
    screen.getByText("3:15 PM");
    expect(screen.queryByText("Main St Clinic")).toBeNull();
  });

  it("shows only the start time, never the end time", () => {
    render(<EventBlockText event={event} familyMembers={[]} height={90} />);
    screen.getByText("3:15 PM");
    expect(screen.queryByText(/4:15/)).toBeNull();
  });

  it("adds location, then one line of the description, as room allows", () => {
    const { unmount } = render(<EventBlockText event={event} familyMembers={[]} height={56} />);
    screen.getByText("Main St Clinic");
    expect(screen.queryByText("Bring insurance card")).toBeNull();
    unmount();
    render(<EventBlockText event={event} familyMembers={[]} height={90} />);
    screen.getByText("Bring insurance card");
    expect(screen.queryByText("Ask about whitening")).toBeNull();
  });

  it("sticks to the top of the visible area", () => {
    const { container } = render(<EventBlockText event={event} familyMembers={[]} height={400} />);
    expect((container.firstChild as HTMLElement).className).toContain("sticky");
  });
});

describe("event text color", () => {
  const members: FamilyMember[] = [
    { id: "navy", name: "Navy", color: "#1E3A8A" },
    { id: "pastel", name: "Pastel", color: "#FFF4D4" },
  ];
  const rgb = (hex: string) => {
    const el = document.createElement("div");
    el.style.color = hex;
    return el.style.color;
  };
  const colorOf = (ids: string[]) => {
    const style = getEventTextStyle(ids, members);
    const el = document.createElement("div");
    Object.assign(el.style, style);
    return el.style.color;
  };

  it("is white on dark colors and dark on light ones", () => {
    expect(colorOf(["navy"])).toBe(rgb(LIGHT_TEXT));
    expect(colorOf(["pastel"])).toBe(rgb(DARK_TEXT));
  });

  it("is dark on the default pastel color", () => {
    expect(colorOf([])).toBe(rgb(DARK_TEXT));
  });

  it("uses dark text on a light chip when striped colors disagree", () => {
    const style = getEventTextStyle(["navy", "pastel"], members);
    expect(style.color).toBe(DARK_TEXT);
    expect(style.backgroundColor).toBeTruthy();
  });
});
