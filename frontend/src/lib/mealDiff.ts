/**
 * Compare a planned meal's details with the library meal it came from.
 * Ingredients are matched by name (case-insensitive, trimmed).
 */
import type { MealIngredient, MealRecipe } from "../types/meals";

export interface MealDetails {
  name: string;
  ingredients: MealIngredient[];
  instructions?: string;
}

export type IngredientStatus = "same" | "new" | "changed";

export interface IngredientDiff {
  status: IngredientStatus;
  qtyDiff: boolean;
  unitDiff: boolean;
  library?: MealIngredient;
}

const clean = (s?: string | null) => (s ?? "").trim();

export const ingredientKey = (name: string) => clean(name).toLowerCase();

export function libraryIndex(ingredients: MealIngredient[] | undefined): Map<string, MealIngredient> {
  const map = new Map<string, MealIngredient>();
  for (const ing of ingredients ?? []) {
    const key = ingredientKey(ing.name);
    if (key && !map.has(key)) map.set(key, ing);
  }
  return map;
}

/** Diff one ingredient row against the library. Returns null for an empty row. */
export function diffIngredient(
  ing: MealIngredient,
  library: Map<string, MealIngredient>
): IngredientDiff | null {
  const key = ingredientKey(ing.name);
  if (!key) return null;
  const lib = library.get(key);
  if (!lib) return { status: "new", qtyDiff: false, unitDiff: false };
  const qtyDiff = clean(ing.quantity) !== clean(lib.quantity);
  const unitDiff = clean(ing.unit) !== clean(lib.unit);
  return { status: qtyDiff || unitDiff ? "changed" : "same", qtyDiff, unitDiff, library: lib };
}

/** Library ingredients that are missing from the day's list. */
export function missingFromDay(day: MealIngredient[], libIngredients: MealIngredient[] | undefined): MealIngredient[] {
  const dayKeys = new Set(day.map((i) => ingredientKey(i.name)).filter(Boolean));
  const seen = new Set<string>();
  return (libIngredients ?? []).filter((i) => {
    const key = ingredientKey(i.name);
    if (!key || dayKeys.has(key) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function namesDiffer(a: string, b: string) {
  return clean(a) !== clean(b);
}

export function instructionsDiffer(a?: string, b?: string) {
  return clean(a) !== clean(b);
}

/** True when the day's details differ from the library meal in any way. */
export function detailsDiffer(day: MealDetails, lib: MealDetails): boolean {
  if (namesDiffer(day.name, lib.name) || instructionsDiffer(day.instructions, lib.instructions)) return true;
  const sig = (list: MealIngredient[]) =>
    list
      .filter((i) => ingredientKey(i.name))
      .map((i) => `${ingredientKey(i.name)}|${clean(i.quantity)}|${clean(i.unit)}`)
      .sort()
      .join("\n");
  return sig(day.ingredients) !== sig(lib.ingredients ?? []);
}

/**
 * Build the library meal that results from sending selected differences to it.
 * Staged keys: "name", "instructions", or "ing:<ingredient key>".
 */
export function applyToLibrary(lib: MealRecipe, day: MealDetails, staged: Set<string>): MealDetails {
  let ingredients = (lib.ingredients ?? []).map((i) => ({ ...i }));
  for (const stagedKey of staged) {
    if (!stagedKey.startsWith("ing:")) continue;
    const key = stagedKey.slice(4);
    const fromDay = day.ingredients.find((i) => ingredientKey(i.name) === key);
    const idx = ingredients.findIndex((i) => ingredientKey(i.name) === key);
    if (fromDay) {
      const next = { name: clean(fromDay.name), quantity: clean(fromDay.quantity), unit: clean(fromDay.unit) };
      if (idx >= 0) ingredients[idx] = next;
      else ingredients.push(next);
    } else if (idx >= 0) {
      ingredients = ingredients.filter((i) => ingredientKey(i.name) !== key);
    }
  }
  return {
    name: staged.has("name") ? day.name : lib.name,
    ingredients,
    instructions: staged.has("instructions") ? day.instructions : lib.instructions,
  };
}
