import { useRef } from "react";
import { useDrag } from "react-dnd";
import type { CalendarEvent } from "../../types/calendar";
import type { FamilyMember } from "../../types/calendar";
import { parseISO } from "date-fns";
import { getEventColorStyle, normalizeCalendarIds } from "./EventColorPattern";
import EventBlockText from "./EventBlockText";

export const EVENT_TYPE = "calendar-event";

interface DraggableEventCardProps {
  event: CalendarEvent;
  familyMembers: FamilyMember[];
  top: number;
  height: number;
  onEventClick?: (event: CalendarEvent) => void;
  onEventMove?: (eventId: string, newStart: Date, newEnd: Date) => void;
  /** Called when a drag of this card ends, wherever it was dropped. */
  onDragEnd?: () => void;
  /** This card is the part of a multi-day event after its first day: it can't be dragged, and shows no start time. */
  continuedFromPreviousDay?: boolean;
}

export default function DraggableEventCard({
  event,
  familyMembers,
  top,
  height,
  onEventClick,
  onEventMove,
  onDragEnd,
  continuedFromPreviousDay = false,
}: DraggableEventCardProps) {
  const ref = useRef<HTMLButtonElement>(null);
  const profileIds = normalizeCalendarIds(event.calendar_id);
  const { style: colorStyle, borderColor } = getEventColorStyle(profileIds, familyMembers);

  const [{ isDragging }, drag] = useDrag({
    type: EVENT_TYPE,
    // Dragging a later day of a multi-day event would be ambiguous; it moves from its first day.
    canDrag: !continuedFromPreviousDay,
    item: () => ({
      id: event.id,
      event,
      start: parseISO(event.start_time),
      end: event.end_time ? parseISO(event.end_time) : new Date(parseISO(event.start_time).getTime() + 60 * 60 * 1000),
    }),
    collect: (monitor) => ({
      isDragging: monitor.isDragging(),
    }),
    end: (item, monitor) => {
      onDragEnd?.();
      const dropResult = monitor.getDropResult<{ date: Date; hour: number; minute: number }>();
      if (dropResult && item && onEventMove) {
        const newStart = new Date(dropResult.date);
        newStart.setHours(dropResult.hour, dropResult.minute, 0, 0);
        const duration = item.end.getTime() - item.start.getTime();
        const newEnd = new Date(newStart.getTime() + duration);
        onEventMove(item.event.id, newStart, newEnd);
      }
    },
  });

  drag(ref);

  return (
    <button
      ref={ref}
      type="button"
      data-calendar-event
      className={`event-clip absolute left-0.5 right-0.5 rounded text-left shadow-sm hover:shadow transition-shadow z-10 ${continuedFromPreviousDay ? "cursor-pointer" : "cursor-grab active:cursor-grabbing"} min-h-0 min-w-0 flex flex-col items-start justify-start`}
      style={{
        top,
        height,
        ...colorStyle,
        borderLeft: `3px solid ${borderColor}`,
        padding: "3px 6px",
        opacity: isDragging ? 0.5 : 1,
      }}
      onClick={(e) => {
        e.stopPropagation();
        onEventClick?.(event);
      }}
    >
      <EventBlockText event={event} familyMembers={familyMembers} height={height} continuedFromPreviousDay={continuedFromPreviousDay} />
    </button>
  );
}
