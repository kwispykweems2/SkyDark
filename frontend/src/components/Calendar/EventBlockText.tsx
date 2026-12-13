import { format, parseISO } from "date-fns";
import type { CalendarEvent, FamilyMember } from "../../types/calendar";
import { getEventTextStyle, normalizeCalendarIds } from "./EventColorPattern";

const BLOCK_PADDING = 6; // vertical padding of an event block, px
const TITLE_ROW = 18; // 14px title line, px
const DETAIL_ROW = 16; // 12px detail line, px

/** How many text rows (the title plus detail lines) fit in an event block `height` px tall. */
export function rowsThatFit(height: number): number {
  return 1 + Math.max(0, Math.floor((height - BLOCK_PADDING - TITLE_ROW) / DETAIL_ROW));
}

function firstLine(text?: string): string | undefined {
  return text?.split(/\r?\n/).map((l) => l.trim()).find(Boolean);
}

interface EventBlockTextProps {
  event: CalendarEvent;
  familyMembers: FamilyMember[];
  /** Height of the event block in the time grid, px. */
  height: number;
  /** This block is the part of a multi-day event after its first day: no start time to show. */
  continuedFromPreviousDay?: boolean;
}

/**
 * Text inside an event block of the Day/Week time grids: title, start time, then the
 * location and the first line of the description as far as the block's height allows.
 * The text sticks to the top of the visible area, so it stays readable on tall events
 * that extend past the top of the view.
 */
export default function EventBlockText({ event, familyMembers, height, continuedFromPreviousDay = false }: EventBlockTextProps) {
  const textStyle = getEventTextStyle(normalizeCalendarIds(event.calendar_id), familyMembers);
  const time = continuedFromPreviousDay ? "Continued" : format(parseISO(event.start_time), "h:mm a");
  const rows = rowsThatFit(height);
  const wrapper = "sticky top-1 w-full min-w-0";

  if (rows === 1) {
    return (
      <div className={`${wrapper} flex items-baseline gap-1.5`} style={textStyle}>
        <span className="truncate text-sm font-semibold leading-[18px]">{event.title}</span>
        <span className="shrink-0 text-xs leading-[18px] opacity-90">{time}</span>
      </div>
    );
  }

  const details = [time, event.location?.trim(), firstLine(event.description)]
    .filter((line): line is string => !!line)
    .slice(0, rows - 1);

  return (
    <div className={wrapper} style={textStyle}>
      <div className="truncate text-sm font-semibold leading-[18px]">{event.title}</div>
      {details.map((line, i) => (
        <div key={i} className="truncate text-xs leading-4 opacity-90">
          {line}
        </div>
      ))}
    </div>
  );
}
