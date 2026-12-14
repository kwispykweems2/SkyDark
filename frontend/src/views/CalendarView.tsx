import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { format, addMonths, subMonths, addWeeks, subWeeks, addDays, subDays, isSameDay, isSameMonth, isSameWeek, startOfWeek } from "date-fns";
import MonthView from "../components/Calendar/MonthView";
import WeekView, { type WeekViewRef } from "../components/Calendar/WeekView";
import DayView, { type DayViewRef } from "../components/Calendar/DayView";
import EventModal from "../components/Calendar/EventModal";
import FilterDropdown from "../components/Calendar/FilterDropdown";
import ViewSwitcher, { type CalendarViewMode } from "../components/Calendar/ViewSwitcher";
import { normalizeCalendarIds } from "../components/Calendar/EventColorPattern";
import { useAppContext } from "../contexts/AppContext";
import { useSkydarkDataContext } from "../contexts/SkydarkDataContext";
import PinPrompt from "../components/Common/PinPrompt";
import ChevronIcon from "../components/Common/ChevronIcon";
import { useMediaQuery } from "../hooks/useMediaQuery";
import { viewForTappedDate, WIDE_SCREEN_QUERY } from "../components/Calendar/calendarScrollUtils";
import type { DraftRange } from "../components/Calendar/draftRange";
import FloatingActionButton from "../components/Common/FloatingActionButton";
import { usePinGate } from "../hooks/usePinGate";
import { serviceAddEvent, serviceUpdateEvent, serviceDeleteEvent } from "../lib/skyDarkApi";
import { eventRangeForDate } from "../lib/dates";
import type { CalendarEvent } from "../types/calendar";

const FALLBACK_EVENTS: CalendarEvent[] = [];

const PHONE_QUERY = "(max-width: 639px)";

/** Title of the calendar header; shortened (abbreviated months, week as a date range) on phones to fit one line. */
function calendarTitle(viewMode: CalendarViewMode, date: Date, short: boolean): string {
  if (viewMode === "month") return format(date, short ? "MMM yyyy" : "MMMM yyyy");
  if (viewMode === "day") return format(date, short ? "EEE, MMM d" : "EEEE, MMM d");
  if (short) {
    const first = startOfWeek(date);
    const last = addDays(first, 6);
    return `${format(first, "MMM d")} – ${format(last, first.getMonth() === last.getMonth() ? "d" : "MMM d")}`;
  }
  return `Week of ${format(date, "MMM d")}`;
}

export default function CalendarView() {
  const skydark = useSkydarkDataContext();
  const [currentDate, setCurrentDate] = useState(new Date());
  const [viewMode, setViewMode] = useState<CalendarViewMode>(() => window.matchMedia?.(PHONE_QUERY).matches ? "agenda" : "month");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState<CalendarEvent | null>(null);
  const [newEventStart, setNewEventStart] = useState<Date | null>(null);
  const [draftRange, setDraftRange] = useState<DraftRange | null>(null);
  const isPhone = useMediaQuery(PHONE_QUERY);
  const [tasksProgress, setTasksProgress] = useState(true);
  const [eventsSelectAll, setEventsSelectAll] = useState(true);
  const [memberVisibility, setMemberVisibility] = useState<Record<string, boolean>>({});
  const { familyMembers } = useAppContext();
  const { runIfUnlocked, pinPromptProps } = usePinGate();
  const weekViewRef = useRef<WeekViewRef>(null);
  const dayViewRef = useRef<DayViewRef>(null);

  const events = skydark?.data.events ?? FALLBACK_EVENTS;

  useEffect(() => {
    if (!skydark?.refetchEvents) return;
    const { start, end } = eventRangeForDate(currentDate, viewMode === "month" ? 1 : 0);
    void skydark.refetchEvents(start, end);
  }, [currentDate, viewMode, skydark?.refetchEvents]);

  // When switching to week or day view, scroll to current time after the component mounts
  useEffect(() => {
    if (viewMode === "week" || viewMode === "day") {
      // Small delay to ensure the view has mounted and measured
      const timer = setTimeout(() => {
        if (viewMode === "week") {
          weekViewRef.current?.scrollToNow();
        } else {
          dayViewRef.current?.scrollToNow();
        }
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [viewMode]);

  const filteredEvents = useMemo(
    () =>
      events.filter((e) => {
        const ids = normalizeCalendarIds(e.calendar_id);
        if (ids.length === 0) return true;
        // Show event if at least one selected (visible) member is assigned to the event.
        return ids.some((id) => memberVisibility[id] !== false);
      }),
    [events, memberVisibility]
  );

  const handleSaveEvent = (data: Partial<CalendarEvent> & { id?: string }) => {
    const isAdd = !data.id;
    const feature = isAdd ? "addEvents" : "editDeleteEvents";
    runIfUnlocked(feature, () => doSaveEvent(data));
  };

  const mutate = async (action: (conn: NonNullable<typeof skydark>["data"]["connection"] & {}) => Promise<unknown>, close = true) => {
    const conn = skydark?.data.connection;
    if (!conn || saving) { setSaveError("Not connected. Reconnect before saving."); return; }
    setSaving(true);
    setSaveError(null);
    try {
      await action(conn);
      await skydark?.refetchEvents();
      if (close) { setEventModalOpen(false); setSelectedEvent(null); }
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Could not save. Your changes have not been saved; please retry.");
    } finally { setSaving(false); }
  };

  const doSaveEvent = (data: Partial<CalendarEvent> & { id?: string }) => mutate(async conn => {
    const payload = {
      title: data.title!, start_time: data.start_time!, end_time: data.end_time,
      all_day: data.all_day ?? false, calendar_id: data.calendar_id,
      description: data.description, location: data.location, sync_push_targets: data.sync_push_targets,
    };
    if (data.id) await serviceUpdateEvent(conn, { event_id: data.id, ...payload });
    else await serviceAddEvent(conn, payload);
  });

  const handleEventMove = (eventId: string, newStart: Date, newEnd: Date) => {
    runIfUnlocked("editDeleteEvents", () => void mutate(conn => serviceUpdateEvent(conn, {
      event_id: eventId, start_time: newStart.toISOString(), end_time: newEnd.toISOString(),
    }), false));
  };
  const handleDeleteEvent = (eventId: string) => {
    runIfUnlocked("editDeleteEvents", () => void mutate(conn => serviceDeleteEvent(conn, eventId)));
  };

  const openNewEvent = (start: Date | null) => {
    runIfUnlocked("addEvents", () => {
      setSaveError(null);
      setSelectedEvent(null);
      setNewEventStart(start);
      setEventModalOpen(true);
    });
  };

  // "+" button: in day view, prefill the viewed day (9:00 AM unless it's today, which keeps "now").
  const handleFabAdd = () => {
    if (viewMode === "day" && !isSameDay(currentDate, new Date())) {
      const start = new Date(currentDate);
      start.setHours(9, 0, 0, 0);
      openNewEvent(start);
    } else {
      openNewEvent(null);
    }
  };

  // The calendar follows the start of the event being added, so its highlight is always on screen.
  // It only moves when the date is outside what the current view shows.
  const handleDraftRangeChange = useCallback(
    (range: DraftRange | null) => {
      setDraftRange(range);
      if (!range) return;
      const shown = (current: Date) =>
        viewMode === "month"
          ? isSameMonth(current, range.start)
          : viewMode === "day"
            ? isSameDay(current, range.start)
            : isSameWeek(current, range.start);
      setCurrentDate((current) => (shown(current) ? current : range.start));
    },
    [viewMode]
  );

  const goPrev = () => {
    if (viewMode === "month") setCurrentDate((d) => subMonths(d, 1));
    else if ((viewMode === "week" || viewMode === "agenda")) setCurrentDate((d) => subWeeks(d, 1));
    else setCurrentDate((d) => subDays(d, 1));
  };
  const goNext = () => {
    if (viewMode === "month") setCurrentDate((d) => addMonths(d, 1));
    else if ((viewMode === "week" || viewMode === "agenda")) setCurrentDate((d) => addWeeks(d, 1));
    else setCurrentDate((d) => addDays(d, 1));
  };
  const goToday = () => {
    setCurrentDate(new Date());
    // In week or day view, also scroll to current time
    if (viewMode === "week") {
      weekViewRef.current?.scrollToNow();
    } else if (viewMode === "day") {
      dayViewRef.current?.scrollToNow();
    }
  };

  return (
    <div className="h-full flex flex-col min-h-0">
      {/* One bar on phones (the two button groups use display: contents so their buttons line up with
          the title; order puts them as: < title > Today | view filter). From sm up: title, controls, options. */}
      <div className="flex-shrink-0 flex items-center gap-0.5 mb-2 sm:mb-6 sm:grid sm:grid-cols-[1fr_auto_1fr] sm:gap-2">
        <h2 className="order-2 min-w-0 truncate text-base sm:text-lg font-semibold text-skydark-text sm:order-none">
          {calendarTitle(viewMode, currentDate, isPhone)}
        </h2>
        <div className="contents sm:flex sm:items-center sm:justify-center sm:gap-1">
          <button className="order-1 btn-icon w-9 h-9 sm:w-12 sm:h-12 sm:order-none" aria-label="Previous" onClick={goPrev}>
            <ChevronIcon direction="left" />
          </button>
          <button className="order-4 btn-ghost px-2.5 sm:min-w-[11rem] gap-1.5 sm:order-none" onClick={goToday}>
            Today
          </button>
          <button className="order-3 btn-icon w-9 h-9 sm:w-12 sm:h-12 sm:order-none" aria-label="Next" onClick={goNext}>
            <ChevronIcon direction="right" />
          </button>
        </div>
        <div className="contents sm:flex sm:items-center sm:justify-end sm:gap-1.5 sm:flex-wrap">
          <div className="order-5 ml-auto sm:ml-0 sm:order-none">
            <ViewSwitcher value={viewMode} onChange={setViewMode} />
          </div>
          <div className="order-6 sm:order-none">
            <FilterDropdown
              familyMembers={familyMembers}
              tasksProgress={tasksProgress}
              onTasksProgressChange={setTasksProgress}
              eventsSelectAll={eventsSelectAll}
              onEventsSelectAllChange={(visible) => { setEventsSelectAll(visible); setMemberVisibility(Object.fromEntries(familyMembers.map(m => [m.id, visible]))); }}
              memberVisibility={memberVisibility}
              onMemberVisibilityChange={(id, visible) =>
                setMemberVisibility((prev) => ({ ...prev, [id]: visible }))
              }
            />
          </div>
        </div>
      </div>
      {saveError && !eventModalOpen && <p role="alert" className="p-3 mb-2 text-red-700 bg-red-50 rounded-xl">{saveError}</p>}
      {viewMode === "agenda" && (
        <div className="overflow-auto min-h-0 space-y-4 pb-20">
          {Array.from({ length: 7 }, (_, i) => addDays(currentDate, i)).map(day => {
            const key = format(day, "yyyy-MM-dd");
            const dayEvents = filteredEvents.filter(e => {
              const start = e.all_day ? e.start_time.slice(0, 10) : format(new Date(e.start_time), "yyyy-MM-dd");
              const end = e.end_time ? (e.all_day ? e.end_time.slice(0, 10) : format(new Date(e.end_time), "yyyy-MM-dd")) : start;
              return key >= start && key <= end;
            }).sort((a,b) => a.start_time.localeCompare(b.start_time));
            return <section key={key} aria-label={format(day, "EEEE, MMMM d")}>
              <h3 className="text-sm font-semibold mb-2">{format(day, "EEEE, MMM d")}</h3>
              {dayEvents.length ? dayEvents.map(event => <button key={event.id} onClick={() => { setSaveError(null); setSelectedEvent(event); setEventModalOpen(true); }} className="w-full min-h-[64px] p-3 mb-2 bg-white border border-gray-200 rounded-xl text-left flex gap-3 items-center">
                <span className="text-xs text-skydark-text-secondary w-16 shrink-0">{event.all_day ? "All day" : format(new Date(event.start_time), "h:mm a")}</span>
                <span className="min-w-0 font-medium break-words">{event.title}</span>
              </button>) : <p className="text-sm text-skydark-text-secondary p-3 bg-white rounded-xl">No events</p>}
            </section>;
          })}
        </div>
      )}
      {viewMode === "month" && (
        <MonthView
          draftRange={draftRange}
          currentDate={currentDate}
          events={filteredEvents}
          familyMembers={familyMembers}
          onDateClick={(d) => {
            setCurrentDate(d);
            setViewMode(viewForTappedDate(window.matchMedia?.(WIDE_SCREEN_QUERY).matches ?? false));
          }}
          onEventClick={(e) => {
            setSaveError(null);
            setSelectedEvent(e);
            setEventModalOpen(true);
          }}
        />
      )}
      {viewMode === "week" && (
        <div className="flex-1 min-h-0 overflow-x-auto"><div className="min-w-[700px] h-full flex flex-col">
        <WeekView
          ref={weekViewRef}
          draftRange={draftRange}
          currentDate={currentDate}
          events={filteredEvents}
          familyMembers={familyMembers}
          onEmptySlotClick={openNewEvent}
          onEventClick={(e) => {
            setSaveError(null);
            setSelectedEvent(e);
            setEventModalOpen(true);
          }}
          onEventMove={handleEventMove}
        />
        </div></div>
      )}
      {viewMode === "day" && (
        <DayView
          ref={dayViewRef}
          draftRange={draftRange}
          currentDate={currentDate}
          events={filteredEvents}
          familyMembers={familyMembers}
          onEventClick={(e) => {
            setSaveError(null);
            setSelectedEvent(e);
            setEventModalOpen(true);
          }}
          onEmptySlotClick={openNewEvent}
        />
      )}

      <EventModal
        open={eventModalOpen}
        onClose={() => {
          setEventModalOpen(false);
          setSelectedEvent(null);
        }}
        event={selectedEvent}
        initialStart={newEventStart}
        onDraftRangeChange={handleDraftRangeChange}
        familyMembers={familyMembers}
        onSave={handleSaveEvent}
        saving={saving}
        error={saveError}
        onDelete={handleDeleteEvent}
      />

      <FloatingActionButton
        items={[
          {
            label: "Add event",
            icon: <span className="text-xl leading-none">+</span>,
            onClick: handleFabAdd,
          },
        ]}
      />
      <PinPrompt {...pinPromptProps} />
    </div>
  );
}
