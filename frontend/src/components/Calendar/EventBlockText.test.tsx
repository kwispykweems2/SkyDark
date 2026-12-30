import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import EventBlockText, { minBlockHeight, rowsThatFit } from "./EventBlockText";
import { getEventColorStyle, getEventTextStyle } from "./EventColorPattern";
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
    expect([28, 40, 56, 72, 200].map((h) => rowsThatFit(h))).toEqual([1, 2, 3, 4, 12]);
  });

  it("needs less room for two lines in the compact (phone) text sizes", () => {
    expect([28, 30, 31, 43, 56].map((h) => rowsThatFit(h, true))).toEqual([1, 2, 2, 3, 4]);
    // The regular sizes are unchanged: an hour-long event 37px tall was a single line.
    expect(rowsThatFit(37)).toBe(1);
    expect(rowsThatFit(37, true)).toBe(2);
  });

  it("gives the time its own second line in an hour-long block on a phone", () => {
    // About what an hour measures in the Week view on a phone (the day headers take part of the screen).
    render(<EventBlockText event={event} familyMembers={[]} height={37} compact />);
    const title = screen.getByText("Dentist");
    const time = screen.getByText("3:15 PM");
    expect(title.tagName).toBe("DIV");
    expect(time.tagName).toBe("DIV");
    expect(title.parentElement).toBe(time.parentElement);
    expect(title.className).toContain("text-[13px]");
    expect(time.className).toContain("text-[11px]");
  });

  it("keeps the time on its own second line on a phone, however short the block", () => {
    // Short events (under an hour, even under half an hour) used to put the time after the title,
    // where it squeezed the title down to a few letters in the narrow phone columns.
    for (const height of [18, 28, 30, 37]) {
      const { unmount } = render(<EventBlockText event={event} familyMembers={[]} height={height} compact />);
      const title = screen.getByText("Dentist");
      const time = screen.getByText("3:15 PM");
      expect(title.tagName).toBe("DIV");
      expect(time.tagName).toBe("DIV");
      expect(title.parentElement).toBe(time.parentElement);
      unmount();
    }
  });

  it("draws the smallest block just tall enough for both lines on a phone", () => {
    expect(minBlockHeight(true)).toBe(30); // 2px padding + 15px title line + 13px time line
    expect(minBlockHeight(false)).toBe(28);
    expect(rowsThatFit(minBlockHeight(true), true)).toBe(2);
  });

  it("keeps the title ahead of the time when a regular-size block is too short for two lines", () => {
    render(<EventBlockText event={event} familyMembers={[]} height={28} />);
    const title = screen.getByText("Dentist");
    const time = screen.getByText("3:15 PM");
    expect(title.tagName).toBe("SPAN");
    expect(title.parentElement).toBe(time.parentElement);
    // The time can't take more than part of the line, so a long time never crowds the title out.
    expect(time.className).toContain("max-w-[45%]");
    expect(title.className).not.toContain("shrink-0");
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

describe("event background", () => {
  const members: FamilyMember[] = [
    { id: "a", name: "A", color: "#1E3A8A" },
    { id: "b", name: "B", color: "#FFF4D4" },
    { id: "c", name: "C", color: "#D4FFD4" },
  ];

  it("is the assignee's solid color for one assignee", () => {
    const { style, borderColor } = getEventColorStyle(["a"], members);
    expect(style.backgroundColor).toBe("#1E3A8A");
    expect(borderColor).toBeTruthy();
  });

  it("is fixed-width stripes of every assignee's color for several, over the first one's color", () => {
    for (const ids of [["a", "b"], ["a", "b", "c"]]) {
      const { style } = getEventColorStyle(ids, members);
      expect(style.backgroundColor).toBe(members.find((m) => m.id === ids[0])!.color); // shown under the stripes
      const image = String(style.backgroundImage);
      expect(image).toContain("repeating-linear-gradient(-45deg");
      for (const id of ids) expect(image).toContain(members.find((m) => m.id === id)!.color);
    }
  });

  it("stripes don't depend on the size of the event, so wide rows show every color too", () => {
    // The stripes used to be an image sized to cover the element, so a very wide row only showed its first color.
    const { style } = getEventColorStyle(["a", "b", "c"], members);
    expect(style.backgroundSize).toBeUndefined();
    expect(String(style.backgroundImage)).toBe(
      "repeating-linear-gradient(-45deg, #1E3A8A 0px 14px, #FFF4D4 14px 28px, #D4FFD4 28px 42px)"
    );
  });
});
