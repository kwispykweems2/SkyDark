import { addDays, parseISO, isSameDay, startOfDay } from "date-fns";
import type { CalendarEvent } from "../../types/calendar";

/** Treats an event as all-day so it never appears in the time grid (e.g. at 12am). */
export function isAllDayEvent(event: CalendarEvent): boolean {
  if (event.all_day === true || (event as { all_day?: number }).all_day === 1)
    return true;
  const start = parseISO(event.start_time);
  if (start.getHours() !== 0 || start.getMinutes() !== 0) return false;
  if (!event.end_time) return true;
  const end = parseISO(event.end_time);
  const durationMs = end.getTime() - start.getTime();
  const sameDay = isSameDay(start, end);
  return sameDay ? durationMs >= 23 * 60 * 60 * 1000 : durationMs >= 24 * 60 * 60 * 1000 - 60000;
}

/**
 * Calculates scroll position (in pixels) so the viewport shows the time range
 * where most events occur. Centers events in view with ~12 hours visible.
 * Adds a small offset above the first event so it's not flush at the top.
 * All-day events (including those starting at 12am) are excluded and do not affect scroll.
 */
export function calculateOptimalScrollPosition(
  events: CalendarEvent[],
  pixelsPerHour: number
): number {
  const timedEvents = events.filter((e) => !isAllDayEvent(e));
  if (timedEvents.length === 0) return 6 * pixelsPerHour;

  const times = timedEvents.map((e) => {
    const start = parseISO(e.start_time);
    return start.getHours() * 60 + start.getMinutes();
  });
  const minMinutes = Math.min(...times);
  const maxMinutes = Math.max(...times);
  const centerMinutes = (minMinutes + maxMinutes) / 2;
  const viewportHours = 12;
  // Show ~0.5 hour above the centered range so first event isn't flush at top
  const paddingMinutes = 30;
  const scrollToMinutes = Math.max(
    0,
    centerMinutes - (viewportHours * 60) / 2 - paddingMinutes
  );
  return (scrollToMinutes / 60) * pixelsPerHour;
}

/** Hours of the day visible at once in the Day and Week time grids (sets the hour height). */
export const VISIBLE_HOURS = 12;

/**
 * Returns scroll offset (in pixels) that centers the reference time in the visible window
 * (VISIBLE_HOURS tall). The returned value can be negative for early morning times
 * (handled by infinite scroll).
 */
export function getInitialScrollTopForWindow(
  referenceDate: Date,
  pixelsPerHour: number,
  visibleHours: number = VISIBLE_HOURS
): number {
  const minutesFromMidnight =
    referenceDate.getHours() * 60 + referenceDate.getMinutes();
  const scrollToMinutes = minutesFromMidnight - (visibleHours / 2) * 60;
  return (scrollToMinutes / 60) * pixelsPerHour;
}

/** Screens at least this wide count as wide screens (Tailwind's `md`). */
export const WIDE_SCREEN_QUERY = "(min-width: 768px)";

/** View a tapped date in the Month view opens: the Day view is too stretched sideways on wide screens. */
export function viewForTappedDate(isWideScreen: boolean): "week" | "day" {
  return isWideScreen ? "week" : "day";
}

/**
 * Space above the time grid, px. Hour labels are centered on their hour line, so the first label
 * (and any label at the top edge after scrolling to a whole hour) would otherwise be half cut off.
 */
export const GRID_TOP_PADDING = 8;

/** Whether the event is on `day`: it starts that day, or started earlier and is still going when the day begins. */
export function eventTouchesDay(event: CalendarEvent, day: Date): boolean {
  const start = parseISO(event.start_time);
  const dayStart = startOfDay(day);
  if (start >= dayStart) return start < addDays(dayStart, 1);
  // An event without an end belongs to its start day only; one ending exactly at midnight doesn't reach the next day.
  return event.end_time ? parseISO(event.end_time) > dayStart : false;
}

/** The part of an event that falls on one day of a time grid. */
export interface EventDaySegment {
  start: Date;
  end: Date;
  /** The event began on an earlier day. */
  continuesFromPrevious: boolean;
  /** The event runs past the end of this day. */
  continuesToNext: boolean;
}

/** The part of `event` on `day`, cut at midnight. An event without an end is shown as an hour long. */
export function eventSegmentForDay(event: CalendarEvent, day: Date): EventDaySegment | null {
  if (!eventTouchesDay(event, day)) return null;
  const start = parseISO(event.start_time);
  const end = event.end_time ? parseISO(event.end_time) : new Date(start.getTime() + 60 * 60 * 1000);
  const dayStart = startOfDay(day);
  const dayEnd = addDays(dayStart, 1);
  return {
    start: start > dayStart ? start : dayStart,
    end: end < dayEnd ? end : dayEnd,
    continuesFromPrevious: start < dayStart,
    continuesToNext: end > dayEnd,
  };
}

/**
 * Start (minutes after midnight) of the new one-hour event for a tap at `tappedMinutes`.
 * The tap is the center of the event: the tapped time is rounded to the nearest half hour and
 * the event starts 30 minutes before that (a tap at 2:30 starts 2:00; a tap at 2:00 starts 1:30).
 * It never starts before midnight.
 */
export function newEventStartMinutes(tappedMinutes: number): number {
  return Math.max(0, Math.round(tappedMinutes / 30) * 30 - 30);
}
