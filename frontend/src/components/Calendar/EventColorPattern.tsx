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

/**
 * Build SVG data URL for diagonal stripe pattern (-45deg).
 * stripes: array of hex colors, equal-width bands.
 */
function buildDiagonalPatternDataUrl(colors: string[]): string {
  const n = colors.length;
  const w = 100;
  const bandWidth = w / n;
  const rects = colors
    .map(
      (c, i) =>
        `<rect x="${i * bandWidth}" y="0" width="${bandWidth + 1}" height="200" fill="${c}"/>`
    )
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="200" viewBox="0 0 100 200">
  <defs>
    <pattern id="d" patternUnits="userSpaceOnUse" width="100" height="200" patternTransform="rotate(-45 0 0)">
      ${rects}
    </pattern>
  </defs>
  <rect width="100" height="200" fill="url(#d)"/>
</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

/** Building and URL-encoding the SVG is costly and the same few colour combos repeat on every render. */
const patternCache = new Map<string, string>();

export interface EventColorStyleResult {
  style: React.CSSProperties;
  borderColor: string;
}

/**
 * Returns style (and border color) for an event based on assigned profiles.
 * Single profile: solid backgroundColor.
 * Multiple profiles: diagonal stripe pattern via backgroundImage.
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

  const cacheKey = colors.join(",");
  let dataUrl = patternCache.get(cacheKey);
  if (!dataUrl) {
    dataUrl = buildDiagonalPatternDataUrl(colors);
    patternCache.set(cacheKey, dataUrl);
  }
  return {
    style: {
      backgroundImage: dataUrl,
      backgroundSize: "cover",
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
