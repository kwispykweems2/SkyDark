import { useMemo } from "react";
import {
  format,
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  addDays,
  isSameMonth,
  isToday,
} from "date-fns";
import type { CalendarEvent } from "../../types/calendar";
import type { FamilyMember } from "../../types/calendar";
import { getEventColorStyle, getEventTextStyle, normalizeCalendarIds } from "./EventColorPattern";
import { rangeCoversDay, type DraftRange } from "./draftRange";
import { eventTouchesDay } from "./calendarScrollUtils";

const MAX_VISIBLE_EVENTS = 3;

interface MonthViewProps {
  currentDate: Date;
  events: CalendarEvent[];
  familyMembers: FamilyMember[];
  onDateClick?: (date: Date) => void;
  onEventClick?: (event: CalendarEvent) => void;
  /** Time range of the event being added; the days it covers are highlighted. */
  draftRange?: DraftRange | null;
}

export default function MonthView({
  currentDate,
  events,
  familyMembers,
  onDateClick,
  onEventClick,
  draftRange,
}: MonthViewProps) {
  const monthStart = startOfMonth(currentDate);
  const monthEnd = endOfMonth(currentDate);
  const calendarStart = startOfWeek(monthStart);
  const calendarEnd = endOfWeek(monthEnd);

  const days: Date[] = [];
  let day = calendarStart;
  while (day <= calendarEnd) {
    days.push(day);
    day = addDays(day, 1);
  }

  // Computed once per events/month change (not on every render, e.g. while a draft highlight moves).
  const eventsByDay = useMemo(() => {
    const map = new Map<number, CalendarEvent[]>();
    for (const d of days) map.set(d.getTime(), events.filter((e) => eventTouchesDay(e, d)));
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events, calendarStart.getTime(), calendarEnd.getTime()]);
  const getEventsForDay = (d: Date) => eventsByDay.get(d.getTime()) ?? [];

  const weekDays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  return (
    // The weeks share the height that is available. Each row is "1fr" (minmax(auto, 1fr)), so a week
    // is never shorter than its tallest day needs (at least 100px) and the grid scrolls if they
    // don't all fit.
    <div
      className="grid grid-cols-7 gap-px bg-gray-200 rounded-lg overflow-auto flex-1 min-h-0"
      style={{ gridTemplateRows: `auto repeat(${days.length / 7}, 1fr)` }}
    >
      {weekDays.map((wd) => (
        <div
          key={wd}
          className="bg-skydark-bg p-2 text-center text-sm font-semibold text-skydark-text"
        >
          {wd}
        </div>
      ))}
      {days.map((d) => {
        const dayEvents = getEventsForDay(d);
        const visibleEvents = dayEvents.slice(0, MAX_VISIBLE_EVENTS);
        const moreCount = dayEvents.length - MAX_VISIBLE_EVENTS;
        const isCurrentMonth = isSameMonth(d, currentDate);

        return (
          <div
            key={d.toISOString()}
            onClick={() => onDateClick?.(d)}
            {...(draftRange && rangeCoversDay(draftRange, d) ? { "data-draft-highlight": true } : {})}
            className={`min-w-0 min-h-[72px] sm:min-h-[100px] p-px sm:p-1 flex flex-col cursor-pointer ${
              draftRange && rangeCoversDay(draftRange, d)
                ? "bg-skydark-accent/15 ring-2 ring-inset ring-skydark-accent"
                : "bg-skydark-bg active:bg-gray-100"
            }`}
          >
            {/* The whole cell opens the day view; this button stays for keyboard/screen-reader access and its click bubbles to the cell. */}
            <button
              type="button"
              aria-label={format(d, "EEEE, MMMM d, yyyy")}
              className={`text-left text-lg font-semibold w-11 h-11 rounded-full flex items-center justify-center mb-1 ${
                !isCurrentMonth ? "text-gray-400" : "text-skydark-text"
              } ${isToday(d) ? "bg-red-100 text-red-700" : ""}`}
            >
              {format(d, "d")}
            </button>
            <div className="flex-1 space-y-px sm:space-y-1 overflow-hidden">
              {visibleEvents.map((ev) => {
                const profileIds = normalizeCalendarIds(ev.calendar_id);
                const { style: colorStyle, borderColor } = getEventColorStyle(profileIds, familyMembers);
                // Includes the light backing behind the text when striped colors make a single text color unreadable.
                const textStyle = getEventTextStyle(profileIds, familyMembers);
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onEventClick?.(ev);
                    }}
                    data-calendar-event
                    className="w-full text-left rounded-sm overflow-hidden whitespace-nowrap text-clip sm:text-ellipsis min-h-0 sm:min-h-[24px] flex items-center px-0.5 py-px sm:px-2 sm:py-1 text-[11px] sm:text-xs leading-[13px] sm:leading-tight font-medium border-l-2 sm:border-l-[3px] transition-shadow hover:shadow-sm"
                    style={{
                      ...colorStyle,
                      color: textStyle.color,
                      borderLeftColor: borderColor,
                    }}
                    title={ev.title}
                  >
                    <span className="min-w-0 overflow-hidden whitespace-nowrap text-clip sm:text-ellipsis" style={textStyle}>{ev.title}</span>
                  </button>
                );
              })}
              {moreCount > 0 && (
                <button
                  type="button"
                  data-calendar-event
                  className="w-full text-left text-[10px] sm:text-xs leading-[12px] sm:leading-normal font-medium text-skydark-text-secondary px-0.5 py-0 sm:px-2 sm:py-1.5 rounded-lg hover:bg-gray-100"
                >
                  +{moreCount} more
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
