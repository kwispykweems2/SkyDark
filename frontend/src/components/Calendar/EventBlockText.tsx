import { format, parseISO } from "date-fns";
import type { CalendarEvent, FamilyMember } from "../../types/calendar";
import { getEventTextStyle, normalizeCalendarIds } from "./EventColorPattern";

/**
 * Sizes of the text rows, px. Phones use smaller text and tighter padding ("compact") so more of a
 * title fits, and so an hour-long event still has room for its time on a second line.
 */
const METRICS = {
  regular: { padding: 6, title: 18, detail: 16, titleText: "text-sm leading-[18px]", detailText: "text-xs leading-4" },
  compact: { padding: 4, title: 15, detail: 13, titleText: "text-[13px] leading-[15px]", detailText: "text-[11px] leading-[13px]" },
} as const;

/** How many text rows (the title plus detail lines) fit in an event block `height` px tall. */
export function rowsThatFit(height: number, compact = false): number {
  const m = compact ? METRICS.compact : METRICS.regular;
  return 1 + Math.max(0, Math.floor((height - m.padding - m.title) / m.detail));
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
  /** Phone-sized text and padding (see METRICS). */
  compact?: boolean;
}

/**
 * Text inside an event block of the Day/Week time grids: title, start time, then the
 * location and the first line of the description as far as the block's height allows.
 * The text sticks to the top of the visible area, so it stays readable on tall events
 * that extend past the top of the view.
 */
export default function EventBlockText({ event, familyMembers, height, continuedFromPreviousDay = false, compact = false }: EventBlockTextProps) {
  const m = compact ? METRICS.compact : METRICS.regular;
  const textStyle = getEventTextStyle(normalizeCalendarIds(event.calendar_id), familyMembers);
  const time = continuedFromPreviousDay ? "Continued" : format(parseISO(event.start_time), "h:mm a");
  const rows = rowsThatFit(height, compact);
  const wrapper = "sticky top-1 w-full min-w-0";

  if (rows === 1) {
    // Too short for two lines: the title shares the line with the time, but the time is capped so it can't crowd the title out.
    return (
      <div className={`${wrapper} flex items-baseline gap-1`} style={textStyle}>
        <span className={`min-w-0 truncate font-semibold ${m.titleText}`}>{event.title}</span>
        <span className={`min-w-0 max-w-[45%] truncate opacity-90 ${m.detailText}`}>{time}</span>
      </div>
    );
  }

  const details = [time, event.location?.trim(), firstLine(event.description)]
    .filter((line): line is string => !!line)
    .slice(0, rows - 1);

  return (
    <div className={wrapper} style={textStyle}>
      <div className={`truncate font-semibold ${m.titleText}`}>{event.title}</div>
      {details.map((line, i) => (
        <div key={i} className={`truncate opacity-90 ${m.detailText}`}>
          {line}
        </div>
      ))}
    </div>
  );
}
