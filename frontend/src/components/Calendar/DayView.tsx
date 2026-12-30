import { forwardRef, useRef, useEffect, useImperativeHandle, useState } from "react";
import { format, parseISO, isSameDay, differenceInMinutes, startOfDay } from "date-fns";
import type { CalendarEvent } from "../../types/calendar";
import type { FamilyMember } from "../../types/calendar";
import { getEventColorStyle, getEventTextStyle, normalizeCalendarIds } from "./EventColorPattern";
import EventBlockText, { minBlockHeight } from "./EventBlockText";
import { PHONE_QUERY, useMediaQuery } from "../../hooks/useMediaQuery";
import { DRAFT_HIGHLIGHT_CLASS, scrollSpanIntoView, spanForDay, type DraftRange } from "./draftRange";
import {
  eventSegmentForDay,
  eventTouchesDay,
  GRID_TOP_PADDING,
  newEventStartMinutes,
  getInitialScrollTopForWindow,
  isAllDayEvent,
  VISIBLE_HOURS,
  type EventDaySegment,
} from "./calendarScrollUtils";

const HOURS = Array.from({ length: 24 }, (_, i) => i);
const DEFAULT_VIEWPORT_PX = 240;

function getEventPosition(segment: EventDaySegment, day: Date, pixelsPerHour: number, dayHeight: number, minHeight: number) {
  const top = (differenceInMinutes(segment.start, startOfDay(day)) / 60) * pixelsPerHour;
  const durationMinutes = Math.max(differenceInMinutes(segment.end, segment.start), 30);
  // An event running past midnight stops at the bottom of the day.
  const height = Math.min(Math.max((durationMinutes / 60) * pixelsPerHour, minHeight), dayHeight - top);
  return { top, height };
}

interface DayViewProps {
  currentDate: Date;
  events: CalendarEvent[];
  familyMembers: FamilyMember[];
  onEventClick?: (event: CalendarEvent) => void;
  /** Called with the start of a one-hour event centered on the tapped point when empty timeline space is tapped. */
  onEmptySlotClick?: (start: Date) => void;
  /** Time range of the event being added, highlighted in the grid. */
  draftRange?: DraftRange | null;
}

export interface DayViewRef {
  scrollToNow: () => void;
}

const DayView = forwardRef<DayViewRef, DayViewProps>(function DayView(
  { currentDate, events, familyMembers, onEventClick, onEmptySlotClick, draftRange },
  ref
) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const fullDayHeightRef = useRef<number>(0);
  const lastInitializedDateRef = useRef<string | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [timeStripHeight, setTimeStripHeight] = useState(DEFAULT_VIEWPORT_PX);

  const isToday = isSameDay(currentDate, now);
  const dateKey = format(currentDate, "yyyy-MM-dd");

  const pixelsPerHour =
    timeStripHeight > 0 ? Math.max(timeStripHeight / VISIBLE_HOURS, 1) : DEFAULT_VIEWPORT_PX / VISIBLE_HOURS;
  const fullDayHeight = HOURS.length * pixelsPerHour;
  fullDayHeightRef.current = fullDayHeight;
  const currentTimeTop = ((now.getHours() * 60 + now.getMinutes()) / 60) * pixelsPerHour;

  // Includes events that began on an earlier day and are still going.
  const dayEventsAll = events.filter((e) => eventTouchesDay(e, currentDate));
  const allDayEvents = dayEventsAll.filter((e) => isAllDayEvent(e));
  const timedEvents = dayEventsAll
    .filter((e) => !isAllDayEvent(e))
    .sort(
      (a, b) =>
        parseISO(a.start_time).getTime() - parseISO(b.start_time).getTime()
    );

  // Timer to update current time every minute
  useEffect(() => {
    const tick = () => setNow(new Date());
    const timerId = window.setInterval(tick, 60_000);
    return () => window.clearInterval(timerId);
  }, []);


  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const updateHeight = () => {
      if (el.clientHeight > 0) {
        setTimeStripHeight(el.clientHeight);
      }
    };
    updateHeight();
    const observer = new ResizeObserver(updateHeight);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Initial scroll position when date changes
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || timeStripHeight <= 0) return;
    if (lastInitializedDateRef.current === dateKey) return;

    const referenceDate = isToday
      ? new Date()
      : (() => {
          const d = new Date();
          d.setHours(13, 0, 0, 0); // centers a 7 AM–7 PM window
          return d;
        })();
    const offset = getInitialScrollTopForWindow(referenceDate, pixelsPerHour);
    el.scrollTop = Math.max(0, offset); // the browser stops it at the bottom; the top is midnight
    lastInitializedDateRef.current = dateKey;
  }, [fullDayHeight, pixelsPerHour, timeStripHeight, isToday, dateKey]);

  const compact = useMediaQuery(PHONE_QUERY);
  const draftSpan = draftRange ? spanForDay(draftRange, currentDate, pixelsPerHour) : null;
  const draftStart = draftRange?.start.getTime();
  const draftEnd = draftRange?.end.getTime();
  // Keep the highlighted time in view when the form moves it.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !draftRange) return;
    const span = spanForDay(draftRange, draftRange.start, pixelsPerHour);
    if (span) scrollSpanIntoView(el, { ...span, top: span.top + GRID_TOP_PADDING }, pixelsPerHour);
  }, [draftStart, draftEnd, pixelsPerHour, dateKey]);

  // Tap on empty timeline space: the new one-hour event is centered on the tapped point.
  const handleGridClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!onEmptySlotClick) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const minutes = ((e.clientY - rect.top) / pixelsPerHour) * 60;
    const slot = newEventStartMinutes(minutes);
    const start = new Date(currentDate);
    start.setHours(Math.floor(slot / 60), slot % 60, 0, 0);
    onEmptySlotClick(start);
  };

  // Expose scrollToNow for parent to call
  useImperativeHandle(
    ref,
    () => ({
      scrollToNow: () => {
        const el = scrollRef.current;
        const dayHeight = fullDayHeightRef.current;
        if (!el || dayHeight <= 0) return;
        const nowDate = new Date();
        const pph = dayHeight / 24;
        const offset = getInitialScrollTopForWindow(nowDate, pph);
        el.scrollTop = Math.max(0, offset);
      },
    }),
    []
  );

  return (
    <div className="flex flex-1 min-h-0 flex-col">
      {/* All-day events header - fixed */}
      <div
        className="flex-shrink-0 border-b border-gray-200 px-3 py-2 flex flex-col gap-1.5 bg-skydark-bg"
        style={{ scrollbarGutter: "stable" }}
      >
        {allDayEvents.length === 0 && (
          <div className="text-xs text-skydark-text-secondary">All day</div>
        )}
        {allDayEvents.slice(0, 2).map((event) => {
          const { style: colorStyle, borderColor } = getEventColorStyle(
            normalizeCalendarIds(event.calendar_id),
            familyMembers
          );
          // Includes the light backing behind the text when striped colors make a single text color unreadable.
          const textStyle = getEventTextStyle(normalizeCalendarIds(event.calendar_id), familyMembers);
          return (
            <button
              key={event.id}
              type="button"
              data-calendar-event
              onClick={() => onEventClick?.(event)}
              className="text-left text-[11px] sm:text-xs px-1.5 py-1 sm:px-2 sm:py-1.5 rounded font-medium w-full truncate"
              style={{
                ...colorStyle,
                color: textStyle.color,
                borderLeft: `3px solid ${borderColor}`,
              }}
            >
              <span className="inline-block max-w-full truncate align-top" style={textStyle}>{event.title}</span>
            </button>
          );
        })}
        {allDayEvents.length > 2 && (
          <div className="text-xs text-skydark-text-secondary">
            +{allDayEvents.length - 2} more
          </div>
        )}
      </div>

      {/* Scrollable time grid */}
      <div
        ref={scrollRef}
        className="flex-1 min-h-0 overflow-x-hidden overflow-y-auto hide-scrollbar"
        style={{ scrollbarGutter: "stable" }}
      >
        <div className="flex" style={{ height: fullDayHeight + GRID_TOP_PADDING, paddingTop: GRID_TOP_PADDING }}>
          {/* Time labels column: each label is centered on its hour line */}
          <div className="relative flex-shrink-0 w-14 border-r border-gray-200 pr-2">
            {HOURS.map((h) => (
              <div
                key={h}
                className="absolute left-0 text-xs leading-4 whitespace-nowrap -translate-y-1/2 text-skydark-text-secondary"
                style={{ top: h * pixelsPerHour }}
              >
                {h === 0
                  ? "12 AM"
                  : h < 12
                  ? `${h} AM`
                  : h === 12
                  ? "12 PM"
                  : `${h - 12} PM`}
              </div>
            ))}
          </div>

          {/* Event grid */}
          <div
            className="flex-1 relative border-l border-gray-200 bg-skydark-bg"
            style={{ minHeight: fullDayHeight }}
            onClick={handleGridClick}
          >
            {/* Current time red line (only on today) */}
            {isToday && (
              <div
                className="absolute left-0 right-0 z-20 pointer-events-none"
                style={{ top: currentTimeTop }}
              >
                <div className="h-0.5 bg-red-500 w-full" />
              </div>
            )}

            {/* Hour lines */}
            {HOURS.slice(1).map((h) => (
              <div
                key={h}
                className="absolute left-0 right-0 border-t border-gray-200 pointer-events-none"
                style={{ top: h * pixelsPerHour }}
              />
            ))}

            {/* Time of the event being added */}
            {draftSpan && (
              <div
                data-draft-highlight
                aria-hidden
                className={DRAFT_HIGHLIGHT_CLASS}
                style={{ top: draftSpan.top, height: draftSpan.height }}
              />
            )}

            {/* Events */}
            {timedEvents.map((event) => {
              const segment = eventSegmentForDay(event, currentDate)!;
              const { top, height } = getEventPosition(segment, currentDate, pixelsPerHour, fullDayHeight, minBlockHeight(compact));
              const { style: colorStyle, borderColor } = getEventColorStyle(
                normalizeCalendarIds(event.calendar_id),
                familyMembers
              );
              return (
                <button
                  key={event.id}
                  type="button"
                  data-calendar-event
                  className="event-clip absolute left-px right-px sm:left-1 sm:right-1 rounded text-left shadow-skydark hover:shadow-skydark-hover transition-shadow z-10 min-h-0 min-w-0 flex flex-col items-start justify-start px-[3px] py-0.5 sm:px-1.5 sm:py-[3px] border-l-2 sm:border-l-[3px]"
                  style={{
                    top,
                    height,
                    ...colorStyle,
                    borderLeftColor: borderColor,
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    onEventClick?.(event);
                  }}
                >
                  <EventBlockText
                    event={event}
                    familyMembers={familyMembers}
                    height={height}
                    continuedFromPreviousDay={segment.continuesFromPrevious}
                    compact={compact}
                  />
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
});

export default DayView;
