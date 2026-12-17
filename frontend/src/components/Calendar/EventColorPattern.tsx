import type { FamilyMember } from "../../types/calendar";
import { DARK_TEXT, readableTextColor } from "../../lib/colors";

const DEFAULT_EVENT_COLOR = "#C8E6F5";
const DEFAULT_BORDER_COLOR = "#3B9BBF";

/** Normalize calendar_id from legacy string or array to string[]. */
export function normalizeCalendarIds(
  calendarId: string | string[] | undefined
): string[] {
  if (!calendarId) return [];
  return Array.isArray(calendarId) ? calendarId : [calendarId];
}

/**
 * Resolve profile IDs to an array of hex colors (profile order preserved).
 * Returns [DEFAULT_EVENT_COLOR] if no profiles or IDs not found.
 */
export function getEventProfileColors(
  profileIds: string[],
  familyMembers: FamilyMember[]
): string[] {
  if (!profileIds?.length) return [DEFAULT_EVENT_COLOR];
  const colors: string[] = [];
  const byId = new Map(familyMembers.map((m) => [m.id, m]));
  for (const id of profileIds) {
    const member = byId.get(id);
    if (member?.color) colors.push(member.color);
  }
  if (colors.length === 0) return [DEFAULT_EVENT_COLOR];
  return colors;
}

/** Width of each color's stripe, px. Fixed, so wide and narrow events get the same stripes (just more or fewer of them). */
const STRIPE_WIDTH = 14;

/** Diagonal stripes (-45deg) cycling through `colors`, repeating at a fixed size whatever the element's size. */
function buildStripes(colors: string[]): string {
  const stops = colors
    .map((c, i) => `${c} ${i * STRIPE_WIDTH}px ${(i + 1) * STRIPE_WIDTH}px`)
    .join(", ");
  return `repeating-linear-gradient(-45deg, ${stops})`;
}

export interface EventColorStyleResult {
  style: React.CSSProperties;
  borderColor: string;
}

/**
 * Returns style (and border color) for an event based on assigned profiles.
 * Single profile: solid backgroundColor.
 * Multiple profiles: fixed-width diagonal stripes of every color via backgroundImage.
 */
export function getEventColorStyle(
  profileIds: string[],
  familyMembers: FamilyMember[]
): EventColorStyleResult {
  const colors = getEventProfileColors(profileIds, familyMembers);

  if (colors.length === 1) {
    return {
      style: { backgroundColor: colors[0] },
      borderColor: colors[0],
    };
  }

  return {
    style: {
      backgroundImage: buildStripes(colors),
      backgroundColor: colors[0],
    },
    borderColor: colors[0],
  };
}

/**
 * Text style that stays readable on the event's background: white on dark colors,
 * dark on light ones. When striped colors (several assignees) disagree, no single
 * text color reads on all of them, so the text sits on a light chip instead.
 */
export function getEventTextStyle(
  profileIds: string[],
  familyMembers: FamilyMember[]
): React.CSSProperties {
  const picks = getEventProfileColors(profileIds, familyMembers).map(readableTextColor);
  if (picks.every((c) => c === picks[0])) return { color: picks[0] };
  return {
    color: DARK_TEXT,
    backgroundColor: "rgba(255, 255, 255, 0.85)",
    borderRadius: 4,
    padding: "0 4px",
  };
}

export { DEFAULT_EVENT_COLOR, DEFAULT_BORDER_COLOR };
