import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { DndProvider } from "react-dnd";
import { TouchBackend } from "react-dnd-touch-backend";
import {
  format,
  startOfWeek,
  startOfDay,
  addDays,
  differenceInMinutes,
  isSameDay,
} from "date-fns";
import type { CalendarEvent } from "../../types/calendar";
import type { FamilyMember } from "../../types/calendar";
import DraggableEventCard from "./DraggableEventCard";
import { minBlockHeight } from "./EventBlockText";
import { PHONE_QUERY, useMediaQuery } from "../../hooks/useMediaQuery";
import { DRAFT_HIGHLIGHT_CLASS, scrollSpanIntoView, spanForDay, type DraftRange } from "./draftRange";
import DropTargetCell from "./DropTargetCell";
import { getEventColorStyle, getEventTextStyle, normalizeCalendarIds } from "./EventColorPattern";
import {
  eventSegmentForDay,
  eventTouchesDay,
  getInitialScrollTopForWindow,
  GRID_TOP_PADDING,
  isAllDayEvent,
  newEventStartMinutes,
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

interface WeekViewProps {
  currentDate: Date;
  events: CalendarEvent[];
  familyMembers: FamilyMember[];
  onEventClick?: (event: CalendarEvent) => void;
  onEventMove?: (eventId: string, newStart: Date, newEnd: Date) => void;
  /** Called with the start of a one-hour event centered on the tapped point when empty space in a day is tapped. */
  onEmptySlotClick?: (start: Date) => void;
  /** Time range of the event being added, highlighted in the grid. */
  draftRange?: DraftRange | null;
}

export interface WeekViewRef {
  scrollToNow: () => void;
}

const WeekView = forwardRef<WeekViewRef, WeekViewProps>(function WeekView(
  { currentDate, events, familyMembers, onEventClick, onEventMove, onEmptySlotClick, draftRange },
  ref
) {
  const weekStart = startOfWeek(currentDate);
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const scrollRef = useRef<HTMLDivElement>(null);
  const lastInitializedWeekRef = useRef<string | null>(null);
  const fullDayHeightRef = useRef<number>(0);
  const lastDragEndRef = useRef(0);
  const compact = useMediaQuery(PHONE_QUERY);
  const [now, setNow] = useState(() => new Date());
  const [timeStripHeight, setTimeStripHeight] = useState(DEFAULT_VIEWPORT_PX);
  const weekContainsToday = days.some((d) => isSameDay(d, now));
  const weekKey = format(weekStart, "yyyy-MM-dd");
  // Use fallback until ResizeObserver reports real height so time labels and grid render correctly
  const pixelsPerHour =
    timeStripHeight > 0 ? Math.max(timeStripHeight / VISIBLE_HOURS, 1) : DEFAULT_VIEWPORT_PX / VISIBLE_HOURS;
  const fullDayHeight = HOURS.length * pixelsPerHour;
  fullDayHeightRef.current = fullDayHeight;
  const currentTimeTop = ((now.getHours() * 60 + now.getMinutes()) / 60) * pixelsPerHour;

  // Tap on empty space in a day column: the new one-hour event is centered on the tapped point.
  const handleColumnClick = (e: React.MouseEvent<HTMLDivElement>, day: Date) => {
    if (!onEmptySlotClick) return;
    // Releasing a mouse drag inside the same column also produces a click; that isn't a tap.
    if (Date.now() - lastDragEndRef.current < 400) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const minutes = ((e.clientY - rect.top) / pixelsPerHour) * 60;
    const slot = newEventStartMinutes(minutes);
    const start = new Date(day);
    start.setHours(Math.floor(slot / 60), slot % 60, 0, 0);
    onEmptySlotClick(start);
  };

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

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || timeStripHeight <= 0) return;
    if (lastInitializedWeekRef.current === weekKey) return;

    const referenceDate = weekContainsToday
      ? new Date()
      : (() => {
          const d = new Date();
          d.setHours(13, 0, 0, 0); // centers a 7 AM–7 PM window
          return d;
        })();
    const offset = getInitialScrollTopForWindow(referenceDate, pixelsPerHour);
    el.scrollTop = Math.max(0, offset); // the browser stops it at the bottom; the top is midnight
    lastInitializedWeekRef.current = weekKey;
  }, [fullDayHeight, pixelsPerHour, timeStripHeight, weekContainsToday, weekKey]);

  const draftStart = draftRange?.start.getTime();
  const draftEnd = draftRange?.end.getTime();
  // Keep the highlighted time in view when the form moves it (after the week's own scroll reset above).
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !draftRange) return;
    const span = spanForDay(draftRange, draftRange.start, pixelsPerHour);
    if (span) scrollSpanIntoView(el, { ...span, top: span.top + GRID_TOP_PADDING }, pixelsPerHour);
  }, [draftStart, draftEnd, pixelsPerHour, weekKey]);

  // Expose scrollToNow for parent to call (e.g., when "Today" button is clicked)
  useImperativeHandle(ref, () => ({
    scrollToNow: () => {
      const el = scrollRef.current;
      const dayHeight = fullDayHeightRef.current;
      if (!el || dayHeight <= 0) return;
      const nowDate = new Date();
      const pph = dayHeight / 24;
      const offset = getInitialScrollTopForWindow(nowDate, pph);
      el.scrollTop = Math.max(0, offset);
    },
  }), []);

  const DAY_HEADER_HEIGHT = 52;
  const currentDayKey = useMemo(
    () => format(now, "yyyy-MM-dd"),
    [now]
  );

  return (
    <DndProvider backend={TouchBackend} options={{ enableMouseEvents: true, delayTouchStart: 250, touchSlop: 12 }}>
      <div className="flex flex-1 min-h-0 flex-col">
        {/* Row 1: day headers */}
        <div
          className="flex flex-shrink-0 bg-skydark-bg border-b border-gray-200"
          style={{ height: DAY_HEADER_HEIGHT, scrollbarGutter: "stable" }}
        >
          <div className="w-14 flex-shrink-0" aria-hidden />
          <div className="flex-1 grid grid-cols-7 gap-px bg-gray-200 min-w-0">
            {days.map((d) => (
              <div
                key={d.toISOString()}
                className="bg-skydark-bg flex flex-col items-center justify-center"
              >
                <span className="text-xs text-skydark-text-secondary">{format(d, "EEE")}</span>
                <span className="text-lg font-semibold text-skydark-text">{format(d, "d")}</span>
              </div>
            ))}
          </div>
        </div>
        {/* Row 2: all-day events (max 2 rows, then +N overflow) */}
        <div
          className="flex flex-shrink-0 bg-skydark-bg border-b border-gray-200"
          style={{ scrollbarGutter: "stable" }}
        >
          <div className="w-14 flex-shrink-0 border-r border-gray-200" aria-hidden />
          <div className="flex-1 grid grid-cols-7 gap-px bg-gray-200 min-w-0">
            {days.map((d) => {
              const dayEvents = events.filter((e) => eventTouchesDay(e, d));
              const allDayEvents = dayEvents.filter((e) => isAllDayEvent(e));
              const visibleEvents = allDayEvents.slice(0, 2);
              const overflowCount = allDayEvents.length - 2;
              return (
                <div
                  key={d.toISOString()}
                  className="bg-skydark-bg px-1 py-1 flex flex-col gap-0.5"
                >
                  {visibleEvents.map((event) => {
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
                        onClick={() => onEventClick?.(event)}
                        data-calendar-event
                        className="text-left text-[11px] sm:text-xs leading-tight px-1 py-0.5 sm:px-1.5 sm:py-1 rounded font-medium truncate w-full min-h-0 min-w-0 justify-start"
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
                  {overflowCount > 0 && (
                    <span className="text-xs text-skydark-text-secondary px-1.5">
                      +{overflowCount} more
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        {/* Row 3: scroll container — 12h viewport onto one 24h day (midnight to midnight) */}
        <div
          ref={scrollRef}
          className="flex-1 min-h-0 overflow-x-hidden overflow-y-auto hide-scrollbar"
          style={{ scrollbarGutter: "stable" }}
        >
          <div className="flex" style={{ height: fullDayHeight + GRID_TOP_PADDING, paddingTop: GRID_TOP_PADDING }}>
                {/* Each label is centered on its hour line */}
                <div className="relative flex-shrink-0 w-14 border-r border-gray-200 pr-2">
                  {HOURS.map((h) => (
                    <div
                      key={h}
                      className="absolute left-0 text-xs leading-4 whitespace-nowrap -translate-y-1/2 text-skydark-text-secondary"
                      style={{ top: h * pixelsPerHour }}
                    >
                      {h === 0 ? "12 AM" : h < 12 ? `${h} AM` : h === 12 ? "12 PM" : `${h - 12} PM`}
                    </div>
                  ))}
                </div>
                <div className="flex-1 grid grid-cols-7 gap-px bg-gray-200 min-w-0">
                  {days.map((d) => {
                    const dayEvents = events.filter((e) => eventTouchesDay(e, d));
                    const timedEvents = dayEvents.filter((e) => !isAllDayEvent(e));
                    return (
                      <div
                        key={d.toISOString()}
                        className="bg-skydark-bg relative"
                        style={{ minHeight: fullDayHeight }}
                        onClick={(e) => handleColumnClick(e, d)}
                      >
                        {format(d, "yyyy-MM-dd") === currentDayKey && (
                          <div
                            className="absolute left-0 right-0 z-20 pointer-events-none"
                            style={{ top: currentTimeTop }}
                          >
                            <div className="h-0.5 bg-red-500 w-full" />
                          </div>
                        )}
                        {HOURS.slice(1).map((h) => (
                          <div
                            key={h}
                            className="absolute left-0 right-0 border-t border-gray-200 pointer-events-none"
                            style={{ top: h * pixelsPerHour }}
                          />
                        ))}
                        {HOURS.map((h) => (
                          <DropTargetCell key={h} date={d} hour={h} pixelsPerHour={pixelsPerHour}>
                            <span className="opacity-0">.</span>
                          </DropTargetCell>
                        ))}
                        {draftRange && (() => {
                          const span = spanForDay(draftRange, d, pixelsPerHour);
                          return span ? (
                            <div
                              data-draft-highlight
                              aria-hidden
                              className={DRAFT_HIGHLIGHT_CLASS}
                              style={{ top: span.top, height: span.height }}
                            />
                          ) : null;
                        })()}
                        {timedEvents.map((event) => {
                          const segment = eventSegmentForDay(event, d)!;
                          const { top, height } = getEventPosition(segment, d, pixelsPerHour, fullDayHeight, minBlockHeight(compact));
                          return (
                            <DraggableEventCard
                              key={event.id}
                              event={event}
                              familyMembers={familyMembers}
                              top={top}
                              height={height}
                              onEventClick={onEventClick}
                              onEventMove={onEventMove}
                              continuedFromPreviousDay={segment.continuesFromPrevious}
                              compact={compact}
                              onDragEnd={() => {
                                lastDragEndRef.current = Date.now();
                              }}
                            />
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
          </div>
        </div>
      </div>
    </DndProvider>
  );
});

export default WeekView;
