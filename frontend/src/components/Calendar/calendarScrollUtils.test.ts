import { describe, expect, it } from "vitest";
import { eventSegmentForDay, eventTouchesDay, newEventStartMinutes, viewForTappedDate, WIDE_SCREEN_QUERY } from "./calendarScrollUtils";
import type { CalendarEvent } from "../../types/calendar";

describe("viewForTappedDate", () => {
  it("opens the week on wide screens and the day on narrow ones", () => {
    expect(viewForTappedDate(true)).toBe("week");
    expect(viewForTappedDate(false)).toBe("day");
  });

  it("treats 768px and wider as a wide screen", () => {
    expect(WIDE_SCREEN_QUERY).toBe("(min-width: 768px)");
  });
});

const at = (day: number, h = 0, m = 0, sec = 0) => new Date(2026, 11, day, h, m, sec);
const event = (start: Date, end?: Date, extra: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id: "e1",
  title: "Trip",
  start_time: start.toISOString(),
  end_time: end?.toISOString(),
  ...extra,
});

describe("eventTouchesDay", () => {
  const trip = event(at(14, 22), at(16, 8)); // Mon 10 PM to Wed 8 AM

  it("is on every day from its start to its end", () => {
    expect([13, 14, 15, 16, 17].map((d) => eventTouchesDay(trip, at(d)))).toEqual([false, true, true, true, false]);
  });

  it("does not reach the day after one that ends exactly at midnight", () => {
    const evening = event(at(14, 22), at(15, 0));
    expect([14, 15].map((d) => eventTouchesDay(evening, at(d)))).toEqual([true, false]);
  });

  it("stays on its start day when it has no end, or a zero length", () => {
    expect([14, 15].map((d) => eventTouchesDay(event(at(14, 23, 30)), at(d)))).toEqual([true, false]);
    expect(eventTouchesDay(event(at(14, 9), at(14, 9)), at(14))).toBe(true);
  });

  it("covers every day of an all-day event, through the last one", () => {
    const allDay = event(at(14), at(16, 23, 59, 59), { all_day: true });
    expect([13, 14, 15, 16, 17].map((d) => eventTouchesDay(allDay, at(d)))).toEqual([false, true, true, true, false]);
  });
});

describe("eventSegmentForDay", () => {
  const trip = event(at(14, 22), at(16, 8));

  it("cuts a multi-day event at midnight", () => {
    const first = eventSegmentForDay(trip, at(14))!;
    expect([first.start.getTime(), first.end.getTime(), first.continuesFromPrevious, first.continuesToNext])
      .toEqual([at(14, 22).getTime(), at(15).getTime(), false, true]);
    const middle = eventSegmentForDay(trip, at(15))!;
    expect([middle.start.getTime(), middle.end.getTime(), middle.continuesFromPrevious, middle.continuesToNext])
      .toEqual([at(15).getTime(), at(16).getTime(), true, true]);
    const last = eventSegmentForDay(trip, at(16))!;
    expect([last.start.getTime(), last.end.getTime(), last.continuesFromPrevious, last.continuesToNext])
      .toEqual([at(16).getTime(), at(16, 8).getTime(), true, false]);
  });

  it("is null on days the event isn't on", () => {
    expect(eventSegmentForDay(trip, at(13))).toBeNull();
    expect(eventSegmentForDay(trip, at(17))).toBeNull();
  });

  it("shows an event without an end as an hour long", () => {
    const seg = eventSegmentForDay(event(at(14, 9)), at(14))!;
    expect(seg.end.getTime()).toBe(at(14, 10).getTime());
  });
});

describe("newEventStartMinutes", () => {
  const hm = (h: number, m = 0) => h * 60 + m;

  it("starts the event so the tapped point is its center", () => {
    expect(newEventStartMinutes(hm(2, 30))).toBe(hm(2, 0)); // tap 2:30 -> 2:00 - 3:00
    expect(newEventStartMinutes(hm(2, 0))).toBe(hm(1, 30)); // tap 2:00 -> 1:30 - 2:30
  });

  it("snaps a tap between marks to the nearest half hour first", () => {
    expect(newEventStartMinutes(hm(2, 10))).toBe(hm(1, 30)); // nearest mark 2:00
    expect(newEventStartMinutes(hm(2, 20))).toBe(hm(2, 0)); // nearest mark 2:30
    expect(newEventStartMinutes(hm(2, 44))).toBe(hm(2, 0)); // nearest mark 2:30
    expect(newEventStartMinutes(hm(2, 46))).toBe(hm(2, 30)); // nearest mark 3:00
  });

  it("never starts before midnight, and can start at 11:30 PM", () => {
    expect(newEventStartMinutes(hm(0, 10))).toBe(0);
    expect(newEventStartMinutes(0)).toBe(0);
    expect(newEventStartMinutes(hm(23, 50))).toBe(hm(23, 30));
  });
});
