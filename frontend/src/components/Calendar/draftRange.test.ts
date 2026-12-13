import { describe, expect, it } from "vitest";
import { draftEventRange, rangeCoversDay, scrollSpanIntoView, spanForDay } from "./draftRange";

const at = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m);

describe("draftEventRange", () => {
  it("is the range between the form's start and end", () => {
    const r = draftEventRange("2026-12-14T10:30", "2026-12-14T11:30", false)!;
    expect([r.start.getTime(), r.end.getTime()]).toEqual([at(14, 10, 30).getTime(), at(14, 11, 30).getTime()]);
  });

  it("shows an end at or before the start as a half-hour marker", () => {
    const r = draftEventRange("2026-12-14T10:30", "2026-12-14T09:00", false)!;
    expect(r.end.getTime()).toBe(at(14, 11, 0).getTime());
  });

  it("is null until there is a valid start", () => {
    expect(draftEventRange("", "", false)).toBeNull();
    expect(draftEventRange("garbage", "", false)).toBeNull();
  });

  it("covers whole days for all-day events", () => {
    const r = draftEventRange("2026-12-14T09:00", "2026-12-15T09:00", true)!;
    expect(r.start.getTime()).toBe(at(14, 0).getTime());
    expect(r.end.getTime()).toBe(new Date(2026, 11, 15, 23, 59, 59).getTime());
  });
});

describe("spanForDay", () => {
  const range = { start: at(14, 10, 30), end: at(14, 11, 30) };

  it("places the range in the day's column", () => {
    expect(spanForDay(range, at(14, 0), 20)).toEqual({ top: 210, height: 20 });
  });

  it("is null for other days", () => {
    expect(spanForDay(range, at(15, 0), 20)).toBeNull();
  });

  it("splits a range that runs past midnight across both days", () => {
    const overnight = { start: at(14, 22), end: at(15, 2) };
    expect(spanForDay(overnight, at(14, 0), 20)).toEqual({ top: 440, height: 40 });
    expect(spanForDay(overnight, at(15, 0), 20)).toEqual({ top: 0, height: 40 });
  });
});

describe("rangeCoversDay", () => {
  it("covers each day the range touches, but not a day it only ends at midnight of", () => {
    const range = { start: at(14, 10), end: at(15, 12) };
    expect([13, 14, 15, 16].map((d) => rangeCoversDay(range, at(d, 0)))).toEqual([false, true, true, false]);
    const endsAtMidnight = { start: at(14, 22), end: at(15, 0) };
    expect(rangeCoversDay(endsAtMidnight, at(15, 0))).toBe(false);
  });
});

describe("scrollSpanIntoView", () => {
  const grid = (scrollTop: number) => ({ scrollTop, clientHeight: 200 }) as HTMLElement;

  it("leaves a visible span alone", () => {
    const el = grid(100);
    scrollSpanIntoView(el, { top: 150, height: 40 }, 20);
    expect(el.scrollTop).toBe(100);
  });

  it("scrolls up to a span above the view, and down to one below it", () => {
    const up = grid(300);
    scrollSpanIntoView(up, { top: 100, height: 40 }, 20);
    expect(up.scrollTop).toBe(80);
    const down = grid(0);
    scrollSpanIntoView(down, { top: 400, height: 40 }, 20);
    expect(down.scrollTop).toBe(260);
  });

  it("doesn't chase a span taller than the view", () => {
    const el = grid(100);
    scrollSpanIntoView(el, { top: 0, height: 480 }, 20);
    expect(el.scrollTop).toBe(100);
  });
});
