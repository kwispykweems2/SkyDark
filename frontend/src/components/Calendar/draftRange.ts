import { addDays, differenceInMinutes, endOfDay, startOfDay } from "date-fns";

/** The time range the open "new event" form currently describes. */
export interface DraftRange {
  start: Date;
  end: Date;
}

const MIN_DRAFT_MINUTES = 30;

/**
 * Range described by the form's start/end values ("yyyy-MM-ddTHH:mm"), or null while they
 * aren't valid. An end at or before the start shows as a short marker at the start.
 */
export function draftEventRange(startTime: string, endTime: string, allDay: boolean): DraftRange | null {
  if (!startTime) return null;
  const start = new Date(allDay ? `${startTime.slice(0, 10)}T00:00:00` : startTime);
  if (Number.isNaN(start.getTime())) return null;
  const endText = allDay ? `${(endTime || startTime).slice(0, 10)}T23:59:59` : endTime;
  let end = endText ? new Date(endText) : start;
  if (Number.isNaN(end.getTime()) || end <= start) {
    end = allDay ? endOfDay(start) : new Date(start.getTime() + MIN_DRAFT_MINUTES * 60_000);
  }
  return { start, end };
}

/** Where `range` falls inside the time grid column of `day`, in px from midnight; null if it doesn't touch that day. */
export function spanForDay(
  range: DraftRange,
  day: Date,
  pixelsPerHour: number
): { top: number; height: number } | null {
  const dayStart = startOfDay(day);
  const dayEnd = addDays(dayStart, 1);
  const from = range.start > dayStart ? range.start : dayStart;
  const to = range.end < dayEnd ? range.end : dayEnd;
  if (to <= from) return null;
  return {
    top: (differenceInMinutes(from, dayStart) / 60) * pixelsPerHour,
    height: Math.max((differenceInMinutes(to, from) / 60) * pixelsPerHour, 8),
  };
}

/** Whether `day` is one of the days `range` covers (a range ending exactly at midnight doesn't cover that next day). */
export function rangeCoversDay(range: DraftRange, day: Date): boolean {
  const first = startOfDay(range.start);
  const last = startOfDay(new Date(range.end.getTime() - 1));
  const d = startOfDay(day);
  return d >= first && d <= last;
}

/** Scrolls a time grid just enough to bring `span` into view; leaves spans taller than the view alone. */
export function scrollSpanIntoView(el: HTMLElement, span: { top: number; height: number }, margin: number): void {
  if (span.height > el.clientHeight) return;
  const bottom = span.top + span.height;
  if (span.top < el.scrollTop) el.scrollTop = Math.max(0, span.top - margin);
  else if (bottom > el.scrollTop + el.clientHeight) el.scrollTop = Math.max(0, bottom + margin - el.clientHeight);
}

/** Look of the highlight in the Day and Week grids. */
export const DRAFT_HIGHLIGHT_CLASS =
  "absolute left-0.5 right-0.5 rounded border-2 border-skydark-accent bg-skydark-accent/20 pointer-events-none z-[5] transition-[top,height] duration-150";
