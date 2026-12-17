import { addDays, format, parseISO } from "date-fns";
import type { CalendarEvent, FamilyMember } from "../../types/calendar";
import { getEventColorStyle, getEventTextStyle, normalizeCalendarIds } from "./EventColorPattern";
import { eventTouchesDay } from "./calendarScrollUtils";

interface AgendaViewProps {
  /** First of the seven days listed. */
  currentDate: Date;
  events: CalendarEvent[];
  familyMembers: FamilyMember[];
  onEventClick?: (event: CalendarEvent) => void;
}

/** Seven days from `currentDate`, each with its events as rows in the assignee's color (the phone's default view). */
export default function AgendaView({ currentDate, events, familyMembers, onEventClick }: AgendaViewProps) {
  return (
    <div className="overflow-auto min-h-0 space-y-4 pb-20">
      {Array.from({ length: 7 }, (_, i) => addDays(currentDate, i)).map((day) => {
        const dayEvents = events
          .filter((e) => eventTouchesDay(e, day))
          .sort((a, b) => parseISO(a.start_time).getTime() - parseISO(b.start_time).getTime());
        return (
          <section key={format(day, "yyyy-MM-dd")} aria-label={format(day, "EEEE, MMMM d")}>
            <h3 className="text-sm font-semibold mb-2">{format(day, "EEEE, MMM d")}</h3>
            {dayEvents.length ? (
              dayEvents.map((event) => {
                const { style: colorStyle, borderColor } = getEventColorStyle(
                  normalizeCalendarIds(event.calendar_id),
                  familyMembers
                );
                // Readable on the assignee's color (white on dark colors, dark on light ones).
                const textStyle = getEventTextStyle(normalizeCalendarIds(event.calendar_id), familyMembers);
                return (
                  <button
                    key={event.id}
                    type="button"
                    data-calendar-event
                    onClick={() => onEventClick?.(event)}
                    className="w-full min-h-[64px] p-3 mb-2 rounded-xl text-left flex gap-3 items-center shadow-skydark"
                    style={{ ...colorStyle, borderLeft: `4px solid ${borderColor}` }}
                  >
                    <span className="text-xs w-16 shrink-0 opacity-90" style={textStyle}>
                      {event.all_day ? "All day" : format(parseISO(event.start_time), "h:mm a")}
                    </span>
                    <span className="min-w-0 font-medium break-words" style={textStyle}>
                      {event.title}
                    </span>
                  </button>
                );
              })
            ) : (
              <p className="text-sm text-skydark-text-secondary p-3 bg-white rounded-xl">No events</p>
            )}
          </section>
        );
      })}
    </div>
  );
}
