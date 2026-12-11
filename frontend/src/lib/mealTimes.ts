/**
 * The four meal times in the planner. The meal types are fixed (every planned meal is stored
 * under one of them), so renaming only changes the label shown, and hiding only removes the
 * row from the grid and Shopping list; planned meals are kept.
 */

export const MEAL_TYPES = ["Breakfast", "Lunch", "Dinner", "Snacks"] as const;
export type MealType = (typeof MEAL_TYPES)[number];

export const MEAL_LABEL_MAX = 20;

/** Only what differs from the defaults is stored (same shape the server keeps). */
export type MealTimeSettings = Partial<Record<MealType, { label?: string; hidden?: boolean }>>;

export interface MealTime {
  key: MealType;
  /** Name to show (custom if renamed, otherwise the default). */
  label: string;
  hidden: boolean;
}

/** Read settings from the server's config defensively; anything unexpected is ignored. */
export function parseMealTimes(raw: unknown): MealTimeSettings {
  const out: MealTimeSettings = {};
  if (!raw || typeof raw !== "object") return out;
  for (const key of MEAL_TYPES) {
    const v = (raw as Record<string, unknown>)[key];
    if (!v || typeof v !== "object") continue;
    const { label, hidden } = v as { label?: unknown; hidden?: unknown };
    const entry: { label?: string; hidden?: boolean } = {};
    if (typeof label === "string" && label.trim()) entry.label = label.trim();
    if (hidden === true) entry.hidden = true;
    if (entry.label || entry.hidden) out[key] = entry;
  }
  return out;
}

/** All four meal times in order, with their current labels and hidden state. */
export function resolveMealTimes(settings?: MealTimeSettings | null): MealTime[] {
  return MEAL_TYPES.map((key) => ({
    key,
    label: settings?.[key]?.label?.trim() || key,
    hidden: settings?.[key]?.hidden === true,
  }));
}

const keyFor = (mealType: string): MealType | undefined =>
  MEAL_TYPES.find((k) => k.toLowerCase() === mealType.trim().toLowerCase());

/** The name to show for a stored meal type (unknown types are shown as stored). */
export function mealTimeLabel(settings: MealTimeSettings | null | undefined, mealType: string): string {
  const key = keyFor(mealType);
  return key ? settings?.[key]?.label?.trim() || key : mealType;
}

export function isMealTimeHidden(settings: MealTimeSettings | null | undefined, mealType: string): boolean {
  const key = keyFor(mealType);
  return key ? settings?.[key]?.hidden === true : false;
}
