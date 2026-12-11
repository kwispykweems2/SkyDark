import { useState, useEffect, useLayoutEffect, useMemo, useRef, useCallback } from "react";
import { format, addDays, startOfWeek, parseISO, isToday, differenceInCalendarDays } from "date-fns";
import MealModal from "../components/Meals/MealModal";
import MealLibraryBoard from "../components/Meals/MealLibraryBoard";
import DropTargetMealCell from "../components/Meals/DropTargetMealCell";
import { useMealDrag, dropAttr } from "../components/Meals/useMealDrag";
import type { DropCell } from "../components/Meals/useMealDrag";
import { MealPicture } from "../components/Meals/MealIcons";
import { usePressHighlight } from "../components/Meals/usePressHighlight";
import PinPrompt from "../components/Common/PinPrompt";
import { useSkydarkDataContext } from "../contexts/SkydarkDataContext";
import { usePinGate } from "../hooks/usePinGate";
import { serviceAddMeal, serviceUpdateMeal, serviceDeleteMeal, serviceDeleteMealRecipe, serviceUpdateMealRecipe, serviceAddMealRecipe, fetchMealRecipeUsage } from "../lib/skyDarkApi";
import { detailsDiffer } from "../lib/mealDiff";
import type { MealSlot, MealRecipe, MealIngredient } from "../types/meals";
import type { SaveMealPayload, PlannedMealsAction, RecipeUsage } from "../components/Meals/MealModal";
import type { SkydarkMeal, SkydarkMealRecipe } from "../lib/skyDarkApi";
import { mealTimeLabel, resolveMealTimes } from "../lib/mealTimes";

const DAYS = 7;
/** Day columns visible at once in the planner grid; the grid scrolls continuously through the days. */
const VISIBLE_DAYS = 7;
/** Day columns never get narrower than this (px), even on a small screen. */
const MIN_DAY_COL_PX = 110;
/** Days kept loaded beyond each visible edge of the grid. */
const BUFFER_DAYS = 14;
/** Most days kept in the grid at once (older ones on the far side are dropped). */
const MAX_RANGE_DAYS = 63;
const ymd = (d: Date) => format(d, "yyyy-MM-dd");
const sundayOf = (d: Date) => startOfWeek(d, { weekStartsOn: 0 });
/** Range of days rendered in the grid. Always starts on a Sunday and holds whole weeks. */
interface DayRange { start: string; days: number; }
/** Smallest Sunday-aligned range covering [from - BUFFER, to + BUFFER] that also keeps as much of `r` as MAX allows. */
function ensureRange(r: DayRange, from: string, to: string): DayRange {
  const needStart = sundayOf(addDays(parseISO(from), -BUFFER_DAYS));
  const needEnd = addDays(sundayOf(addDays(parseISO(to), BUFFER_DAYS)), 6);
  const curStart = parseISO(r.start);
  const curEnd = addDays(curStart, r.days - 1);
  let start = needStart < curStart ? needStart : curStart;
  let end = needEnd > curEnd ? needEnd : curEnd;
  if (differenceInCalendarDays(end, start) + 1 > MAX_RANGE_DAYS) {
    start = needStart;
    end = needEnd;
  }
  return { start: ymd(start), days: differenceInCalendarDays(end, start) + 1 };
}
/** Width of the pinned meal-type column (px). */
const MEAL_COL_PX = 96;
const STORAGE_MEALS = "skydark_meals";
const STORAGE_RECIPES = "skydark_recipes";
const STORAGE_WEEK_MODE = "skydark_meals_week_mode";
/** "rolling" = 7 days starting today; "calendar" = Sunday–Saturday week. */
type WeekMode = "rolling" | "calendar";

function loadMeals(): MealSlot[] {
  try {
    const raw = localStorage.getItem(STORAGE_MEALS);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return [];
}

function loadRecipes(): MealRecipe[] {
  try {
    const raw = localStorage.getItem(STORAGE_RECIPES);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return [];
}

function parseIngredients(raw: SkydarkMeal["ingredients"]): MealIngredient[] | undefined {
  if (!raw) return undefined;
  if (Array.isArray(raw)) {
    return raw.map((i) => ({
      name: i.name ?? "",
      quantity: i.quantity ?? "",
      unit: i.unit ?? "",
    }));
  }
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.map((i: { name?: string; quantity?: string; unit?: string }) => ({
        name: i.name ?? "",
        quantity: i.quantity ?? "",
        unit: i.unit ?? "",
      }));
    }
  } catch {
    return [{ name: raw, quantity: "", unit: "" }];
  }
  return undefined;
}

function skydarkMealsToSlots(rows: SkydarkMeal[]): MealSlot[] {
  return rows.map((m) => ({
    id: m.id,
    date: m.meal_date,
    mealType: m.meal_type,
    name: m.name,
    recipeId: m.meal_recipe_id ?? undefined,
    isCustom: !!m.is_custom,
    ingredients: parseIngredients(m.ingredients),
    instructions: m.instructions ?? undefined,
  }));
}

function recipesFromSkydark(rows: SkydarkMealRecipe[]): MealRecipe[] {
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    ingredients: (r.ingredients ?? []).map((i) => ({
      name: i.name ?? "",
      quantity: i.quantity ?? "",
      unit: i.unit ?? "",
    })),
    instructions: r.instructions ?? undefined,
    categoryId: r.category_id ?? undefined,
  }));
}

/** What is being dragged: a library meal from the library board, or a planned meal. */
type MealDragPayload = { kind: "recipe"; recipe: MealRecipe } | { kind: "meal"; meal: MealSlot };

/** Meal-type column stays put while the days scroll underneath it. */
const PINNED_COL = "sticky left-0 z-10 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.15)]";

/** Marks a day that is a custom version of a library meal. */
function CustomBadge({ className = "ml-auto" }: { className?: string }) {
  return (
    <span
      className={`${className} shrink-0 rounded-full bg-amber-100 text-amber-900 text-[10px] font-semibold px-1.5 py-0.5`}
      title="Custom version of a library meal"
    >
      custom
    </span>
  );
}

export default function MealsView() {
  const skydark = useSkydarkDataContext();
  const { runIfUnlocked, pinPromptProps } = usePinGate();
  const [weekMode, setWeekMode] = useState<WeekMode>(() => {
    try { return localStorage.getItem(STORAGE_WEEK_MODE) === "calendar" ? "calendar" : "rolling"; } catch { return "rolling"; }
  });
  useEffect(() => { try { localStorage.setItem(STORAGE_WEEK_MODE, weekMode); } catch { /* ignore */ } }, [weekMode]);
  // Recomputed each render so the grid follows the date after midnight.
  const todayStr = ymd(new Date());
  /** "Home" position: today (Next 7 days) or this week's Sunday (Sun–Sat). */
  const anchorFor = useCallback(
    (mode: WeekMode) => (mode === "calendar" ? ymd(sundayOf(parseISO(todayStr))) : todayStr),
    [todayStr]
  );
  const anchorStr = anchorFor(weekMode);
  /** Days rendered in the grid, and the first day visible on its left. */
  const [range, setRange] = useState<DayRange>(() => ensureRange({ start: ymd(sundayOf(new Date())), days: 7 }, anchorStr, anchorStr));
  const [leftDay, setLeftDay] = useState(anchorStr);
  const weekStart = useMemo(() => parseISO(leftDay), [leftDay]);
  const [error, setError] = useState<string | null>(null);
  const rangeEnd = ymd(addDays(parseISO(range.start), range.days - 1));
  useEffect(() => {
    // Short delay so fast scrolling doesn't send a request for every week passed.
    const t = window.setTimeout(() => void skydark?.refetchMeals(range.start, rangeEnd), 250);
    return () => window.clearTimeout(t);
  }, [range.start, rangeEnd, skydark?.refetchMeals]);
  const [localMeals, setLocalMeals] = useState<MealSlot[]>(loadMeals);
  const [localRecipes, setLocalRecipes] = useState<MealRecipe[]>(loadRecipes);

  const serverMeals = useMemo(() => {
    if (!skydark?.data?.connection || !skydark.data.meals) return [];
    return skydarkMealsToSlots(skydark.data.meals);
  }, [skydark?.data?.connection, skydark?.data?.meals]);

  const serverRecipes = useMemo(() => {
    if (!skydark?.data?.connection || !skydark.data.recipes) return [];
    return recipesFromSkydark(skydark.data.recipes);
  }, [skydark?.data?.connection, skydark?.data?.recipes]);

  const recipes = skydark?.data?.connection ? serverRecipes : localRecipes;
  // Offline (browser storage) mode: linked days read their details from the library, like the server does.
  const resolvedLocalMeals = useMemo(
    () =>
      localMeals.map((m) => {
        const r = m.recipeId && !m.isCustom ? localRecipes.find((x) => x.id === m.recipeId) : undefined;
        return r ? { ...m, name: r.name, ingredients: r.ingredients, instructions: r.instructions, imageUrl: r.imageUrl } : m;
      }),
    [localMeals, localRecipes]
  );
  const meals = skydark?.data?.connection ? serverMeals : resolvedLocalMeals;

  useEffect(() => {
    if (!skydark?.data?.connection) try { localStorage.setItem(STORAGE_MEALS, JSON.stringify(localMeals)); } catch { /* ignore */ }
  }, [skydark?.data?.connection, localMeals]);
  useEffect(() => {
    try { localStorage.setItem(STORAGE_RECIPES, JSON.stringify(localRecipes)); } catch { /* ignore */ }
  }, [localRecipes]);
  const [modalOpen, setModalOpen] = useState(false);
  const [slotForModal, setSlotForModal] = useState<{ date: string; mealType: string } | null>(null);
  const [editSlot, setEditSlot] = useState<MealSlot | null>(null);
  const [viewRecipe, setViewRecipe] = useState<MealRecipe | null>(null);

  // The planner cell whose dialog is open stays highlighted until the dialog closes.
  const activeCell = !modalOpen ? null : slotForModal ?? (editSlot ? { date: editSlot.date, mealType: editSlot.mealType } : null);
  const isActiveCell = (date: string, mealType: string) =>
    !!activeCell && activeCell.date === date && activeCell.mealType === mealType;
  // A finger resting on a cell lights it after a short delay; swiping past never does.
  const { pressed, pressProps } = usePressHighlight();

  const openAddModal = (date: string, mealType: string) => {
    runIfUnlocked("meals", () => {
      setSlotForModal({ date, mealType });
      setEditSlot(null);
      setModalOpen(true);
    });
  };

  const openEditModal = (slot: MealSlot) => {
    runIfUnlocked("meals", () => {
      setEditSlot(slot);
      setSlotForModal(null);
      setModalOpen(true);
    });
  };

  /** A category picked in the dialog is saved on the library meal first. */
  const applyCategoryChange = async (data: SaveMealPayload) => {
    const conn = skydark?.data?.connection;
    if (!data.categoryChange) return;
    const { recipeId, categoryId } = data.categoryChange;
    if (conn) {
      try {
        await serviceUpdateMealRecipe(conn, { recipe_id: recipeId, category_id: categoryId });
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not change the category. Please retry.");
      }
      return;
    }
    setLocalRecipes((prev) => prev.map((r) => (r.id === recipeId ? { ...r, categoryId: categoryId || undefined } : r)));
  };

  const handleSaveMeal = (data: SaveMealPayload) => {
    runIfUnlocked("meals", async () => {
      await applyCategoryChange(data);
      await doSaveMeal(data);
    });
  };

  const doSaveMeal = async (data: SaveMealPayload) => {
    setError(null);
    const conn = skydark?.data?.connection;
    const ingredients = data.ingredients.map((i) => ({
      name: i.name,
      quantity: i.quantity ?? "",
      unit: i.unit ?? "",
    }));
    const recipeId = editSlot?.recipeId;

    if (conn) {
      try {
        if (data.slotId) {
          // Send chosen changes to the library first; the server then compares the
          // day with the (updated) library meal and keeps it linked if they match,
          // otherwise stores a custom version for this day.
          if (data.libraryUpdate && recipeId) {
            await serviceUpdateMealRecipe(conn, {
              recipe_id: recipeId,
              name: data.libraryUpdate.name,
              ingredients: data.libraryUpdate.ingredients.map((i) => ({ name: i.name, quantity: i.quantity ?? "", unit: i.unit ?? "" })),
              instructions: data.libraryUpdate.instructions ?? "",
            });
          }
          await serviceUpdateMeal(conn, {
            meal_id: data.slotId,
            name: data.name,
            ingredients,
            instructions: data.instructions ?? "",
          });
        } else if (slotForModal) {
          await serviceAddMeal(conn, {
            name: data.name,
            meal_date: slotForModal.date,
            meal_type: slotForModal.mealType,
            ingredients,
            instructions: data.instructions,
            save_to_library: data.saveToLibrary,
          });
        }
        await skydark?.refetch();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not save the meal. Please retry.");
        return;
      }
      setModalOpen(false);
      setSlotForModal(null);
      setEditSlot(null);
      return;
    }

    if (data.slotId) {
      let lib = recipeId ? localRecipes.find((r) => r.id === recipeId) : undefined;
      if (lib && data.libraryUpdate) {
        lib = { ...lib, ...data.libraryUpdate };
        const updated = lib;
        setLocalRecipes((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      }
      const day = { name: data.name, ingredients: data.ingredients, instructions: data.instructions };
      const isCustom = !!lib && detailsDiffer(day, lib);
      setLocalMeals((prev) =>
        prev.map((m) =>
          m.id === data.slotId
            ? { ...m, name: data.name, ingredients: data.ingredients.length ? data.ingredients : undefined, imageUrl: data.imageUrl, instructions: data.instructions, isCustom }
            : m
        )
      );
    } else if (slotForModal) {
      const newRecipeId = data.saveToLibrary ? `recipe-${Date.now()}` : undefined;
      const id = `${slotForModal.date}-${slotForModal.mealType}-${Date.now()}`;
      setLocalMeals((prev) => [
        ...prev,
        { id, date: slotForModal.date, mealType: slotForModal.mealType, name: data.name, ingredients: data.ingredients.length ? data.ingredients : undefined, imageUrl: data.imageUrl, instructions: data.instructions, recipeId: newRecipeId, isCustom: false },
      ]);
      if (data.saveToLibrary) {
        setLocalRecipes((prev) => [...prev, { id: newRecipeId!, name: data.name, ingredients: data.ingredients, imageUrl: data.imageUrl, instructions: data.instructions }]);
      }
    }
    setModalOpen(false);
    setSlotForModal(null);
    setEditSlot(null);
  };

  const handleAssignFromLibrary = (recipe: MealRecipe) => {
    if (!slotForModal) return;
    runIfUnlocked("meals", () => doAssignFromLibrary(recipe));
  };

  const doAssignFromLibrary = async (recipe: MealRecipe) => {
    if (!slotForModal) return;
    setError(null);
    const conn = skydark?.data?.connection;
    if (conn) {
      try {
        await serviceAddMeal(conn, {
          name: recipe.name,
          meal_date: slotForModal.date,
          meal_type: slotForModal.mealType,
          ingredients: recipe.ingredients,
          meal_recipe_id: recipe.id,
          instructions: recipe.instructions,
        });
        await skydark?.refetch();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not save the meal. Please retry.");
        return;
      }
    } else {
      const id = `${slotForModal.date}-${slotForModal.mealType}-${Date.now()}`;
      setLocalMeals((prev) => [...prev, { id, date: slotForModal.date, mealType: slotForModal.mealType, name: recipe.name, ingredients: recipe.ingredients, imageUrl: recipe.imageUrl, instructions: recipe.instructions, recipeId: recipe.id, isCustom: false }]);
    }
    setModalOpen(false);
    setSlotForModal(null);
  };

  const handleRemoveMeal = (slotId: string) => {
    runIfUnlocked("meals", () => doRemoveMeal(slotId));
  };

  const doRemoveMeal = async (slotId: string) => {
    setError(null);
    const conn = skydark?.data?.connection;
    if (conn) {
      try {
        await serviceDeleteMeal(conn, slotId);
        await skydark?.refetch();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not save the meal. Please retry.");
        return;
      }
    } else {
      setLocalMeals((prev) => prev.filter((m) => m.id !== slotId));
    }
    setModalOpen(false);
    setSlotForModal(null);
    setEditSlot(null);
  };

  const handleRemoveFromLibrary = (recipeId: string, plannedMeals: PlannedMealsAction) => {
    runIfUnlocked("meals", () => doRemoveFromLibrary(recipeId, plannedMeals));
  };

  const getRecipeUsage = async (recipeId: string): Promise<RecipeUsage> => {
    const conn = skydark?.data?.connection;
    if (conn) {
      const u = await fetchMealRecipeUsage(conn, recipeId);
      return { total: u.total, custom: u.custom, firstDate: u.first_date, lastDate: u.last_date };
    }
    const used = localMeals.filter((m) => m.recipeId === recipeId).map((m) => m.date).sort();
    return {
      total: used.length,
      custom: localMeals.filter((m) => m.recipeId === recipeId && m.isCustom).length,
      firstDate: used[0],
      lastDate: used[used.length - 1],
    };
  };

  const doRemoveFromLibrary = async (recipeId: string, plannedMeals: PlannedMealsAction) => {
    setError(null);
    const conn = skydark?.data?.connection;
    if (conn) {
      try {
        await serviceDeleteMealRecipe(conn, recipeId, plannedMeals);
        await skydark?.refetch();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not delete the meal. Please retry.");
        return;
      }
    } else {
      const lib = localRecipes.find((r) => r.id === recipeId);
      setLocalRecipes((prev) => prev.filter((r) => r.id !== recipeId));
      setLocalMeals((prev) =>
        plannedMeals === "delete"
          ? prev.filter((m) => m.recipeId !== recipeId)
          : prev.map((m) => {
              if (m.recipeId !== recipeId) return m;
              const copy = !m.isCustom && lib ? { name: lib.name, ingredients: lib.ingredients, instructions: lib.instructions, imageUrl: lib.imageUrl } : {};
              return { ...m, ...copy, recipeId: undefined, isCustom: false };
            })
      );
    }
    setModalOpen(false);
    setEditSlot(null);
    setViewRecipe(null);
  };

  const handleUpdateRecipe = (recipeId: string, data: SaveMealPayload) => {
    runIfUnlocked("meals", async () => {
      await applyCategoryChange(data);
      await doUpdateRecipe(recipeId, data);
    });
  };

  const doUpdateRecipe = async (recipeId: string, data: SaveMealPayload) => {
    setError(null);
    const conn = skydark?.data?.connection;
    if (conn) {
      try {
        await serviceUpdateMealRecipe(conn, {
          recipe_id: recipeId,
          name: data.name,
          ingredients: data.ingredients.map((i) => ({ name: i.name, quantity: i.quantity ?? "", unit: i.unit ?? "" })),
          instructions: data.instructions ?? "",
        });
        await skydark?.refetch();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not save the recipe. Please retry.");
        return;
      }
      setViewRecipe(null);
      return;
    }
    const updated = { id: recipeId, name: data.name, ingredients: data.ingredients, imageUrl: data.imageUrl, instructions: data.instructions };
    setLocalRecipes((prev) => prev.map((r) => (r.id === recipeId ? { ...r, ...updated } : r)));
    // Linked days follow the library automatically; custom days that now match re-link.
    setLocalMeals((prev) =>
      prev.map((m) =>
        m.recipeId === recipeId && m.isCustom && !detailsDiffer({ name: m.name, ingredients: m.ingredients ?? [], instructions: m.instructions }, updated)
          ? { ...m, isCustom: false }
          : m
      )
    );
    setViewRecipe(null);
  };

  const handleDropFromPopular = (recipe: MealRecipe, date: string, mealType: string) => {
    runIfUnlocked("meals", () => void doPlaceRecipe(recipe, date, mealType));
  };

  /** Put a library meal in a slot; a meal already there is replaced (with Undo). */
  const doPlaceRecipe = async (recipe: MealRecipe, date: string, mealType: string) => {
    setError(null);
    setSelectedRecipe(null);
    const old = slotMapRef.current.get(`${date}|${mealType}`);
    const conn = skydark?.data?.connection;
    if (conn) {
      try {
        if (old) await serviceDeleteMeal(conn, old.id);
        await serviceAddMeal(conn, {
          name: recipe.name,
          meal_date: date,
          meal_type: mealType,
          ingredients: recipe.ingredients,
          meal_recipe_id: recipe.id,
          instructions: recipe.instructions,
        });
        await skydark?.refetch();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not save the meal. Please retry.");
        return;
      }
    } else {
      const id = `${date}-${mealType}-${Date.now()}`;
      setLocalMeals((prev) => [
        ...prev.filter((m) => m.id !== old?.id),
        { id, date, mealType, name: recipe.name, ingredients: recipe.ingredients, imageUrl: recipe.imageUrl, instructions: recipe.instructions, recipeId: recipe.id, isCustom: false },
      ]);
    }
    if (old) {
      showUndo(`Replaced ${old.name || "meal"} with ${recipe.name}.`, () =>
        runIfUnlocked("meals", () => void restoreMeal(old))
      );
    }
  };

  /** Undo a replace: put the earlier meal back in its slot. */
  const restoreMeal = async (old: MealSlot) => {
    setError(null);
    const current = slotMapRef.current.get(`${old.date}|${old.mealType}`);
    const conn = skydark?.data?.connection;
    if (conn) {
      try {
        if (current) await serviceDeleteMeal(conn, current.id);
        await serviceAddMeal(conn, {
          name: old.name,
          meal_date: old.date,
          meal_type: old.mealType,
          ingredients: old.ingredients,
          ...(old.recipeId ? { meal_recipe_id: old.recipeId } : {}),
          instructions: old.instructions,
        });
        await skydark?.refetch();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not undo. Please retry.");
      }
      return;
    }
    setLocalMeals((prev) => [...prev.filter((m) => m.id !== current?.id), old]);
  };

  const [undo, setUndo] = useState<{ message: string; action: () => void } | null>(null);
  const undoTimer = useRef<number | undefined>(undefined);
  const showUndo = (message: string, action: () => void) => {
    window.clearTimeout(undoTimer.current);
    setUndo({ message, action });
    undoTimer.current = window.setTimeout(() => setUndo(null), 8000);
  };

  /** Tap-to-place: a library meal tapped on the board waits for a slot tap. */
  const [selectedRecipe, setSelectedRecipe] = useState<MealRecipe | null>(null);
  const cellClick = (date: string, mealType: string, slot?: MealSlot) => {
    if (selectedRecipe) handleDropFromPopular(selectedRecipe, date, mealType);
    else if (slot) openEditModal(slot);
    else openAddModal(date, mealType);
  };

  const handleQuickAdd = async (name: string, categoryId: string) => {
    const conn = skydark?.data?.connection;
    if (!conn) return;
    setError(null);
    try {
      await serviceAddMealRecipe(conn, { name, ingredients: [], category_id: categoryId || undefined });
      await skydark?.refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add the meal. Please retry.");
    }
  };

  /** Meal times shown as rows in the grid (hidden ones are left out; their planned meals are kept). */
  const mealTimeSettings = skydark?.data?.config?.meal_times;
  const visibleMealTimes = useMemo(() => resolveMealTimes(mealTimeSettings).filter((t) => !t.hidden), [mealTimeSettings]);
  const mealTypeLabel = useCallback((mealType: string) => mealTimeLabel(mealTimeSettings, mealType), [mealTimeSettings]);

  const mealCategories = useMemo(
    () => (skydark?.data?.mealCategories ?? []).map((c) => ({ id: c.id, name: c.name, color: c.color ?? undefined })),
    [skydark?.data?.mealCategories]
  );
  const categoryColor = (slot?: MealSlot): string | undefined => {
    if (!slot?.recipeId) return undefined;
    const catId = recipes.find((r) => r.id === slot.recipeId)?.categoryId;
    return catId ? mealCategories.find((c) => c.id === catId)?.color : undefined;
  };

  const weekDates = Array.from({ length: DAYS }, (_, i) => addDays(weekStart, i)); // narrow (list) layout
  const rangeDates = useMemo(
    () => Array.from({ length: range.days }, (_, i) => addDays(parseISO(range.start), i)),
    [range.start, range.days]
  );
  const slotMap = useMemo(() => {
    const m = new Map<string, MealSlot>();
    for (const meal of meals) {
      const k = `${meal.date}|${meal.mealType}`;
      if (!m.has(k)) m.set(k, meal);
    }
    return m;
  }, [meals]);
  const slotMapRef = useRef(slotMap);
  slotMapRef.current = slotMap;

  const gridScrollRef = useRef<HTMLDivElement>(null);
  // ---- Drag and drop: library meal -> any slot (replaces, with Undo); planned meal -> another slot (swap if taken) ----
  const slotAt = (date: string, mealType: string) => slotMap.get(`${date}|${mealType}`);
  const doMoveMeal = async (meal: MealSlot, cell: DropCell) => {
    setError(null);
    const other = slotAt(cell.date, cell.mealType);
    const conn = skydark?.data?.connection;
    if (conn) {
      try {
        await serviceUpdateMeal(conn, { meal_id: meal.id, meal_date: cell.date, meal_type: cell.mealType });
        if (other && other.id !== meal.id) {
          await serviceUpdateMeal(conn, { meal_id: other.id, meal_date: meal.date, meal_type: meal.mealType });
        }
        await skydark?.refetch();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not move the meal. Please retry.");
      }
      return;
    }
    setLocalMeals((prev) =>
      prev.map((m) =>
        m.id === meal.id
          ? { ...m, date: cell.date, mealType: cell.mealType }
          : other && m.id === other.id
            ? { ...m, date: meal.date, mealType: meal.mealType }
            : m
      )
    );
  };
  const { dragSource, overState, ghost, dragging } = useMealDrag<MealDragPayload>({
    scrollRef: gridScrollRef,
    canDrop: (p, cell) => {
      if (p.kind === "recipe") return true; // a meal already there is replaced (with Undo)
      return !(p.meal.date === cell.date && p.meal.mealType === cell.mealType);
    },
    onDrop: (p, cell) => {
      if (p.kind === "recipe") handleDropFromPopular(p.recipe, cell.date, cell.mealType);
      else runIfUnlocked("meals", () => void doMoveMeal(p.meal, cell));
    },
  });
  const dragLabel = (name: string, seed: string | undefined, imageUrl?: string) => (
    <>
      <MealPicture imageUrl={imageUrl} seed={seed} className="w-8 h-8 rounded shrink-0" iconClassName="w-5 h-5" />
      <span className="truncate">{name}</span>
    </>
  );
  const isDraggedMeal = (slot?: MealSlot) => !!slot && dragging?.kind === "meal" && dragging.meal.id === slot.id;
  /** Drop highlight for a cell. The dragged meal's own cell shows none (it is where the meal already is). */
  const cellOver = (date: string, mealType: string) =>
    dragging?.kind === "meal" && dragging.meal.date === date && dragging.meal.mealType === mealType ? null : overState(date, mealType);

  // ---- Continuous sideways scrolling of the grid ----
  // Day columns are sized so VISIBLE_DAYS fit next to the meal column.
  const [dayColPx, setDayColPx] = useState(160);
  useEffect(() => {
    const el = gridScrollRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      if (w > 0) setDayColPx(Math.max(MIN_DAY_COL_PX, Math.floor((w - MEAL_COL_PX) / VISIBLE_DAYS)));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const rangeRef = useRef(range);
  rangeRef.current = range;
  const modeRef = useRef(weekMode);
  modeRef.current = weekMode;
  const colRef = useRef(dayColPx);
  colRef.current = dayColPx;
  const leftDayRef = useRef(leftDay);
  leftDayRef.current = leftDay;
  /** Scroll position work to do right after the next render (DOM already has the new columns). */
  const pendingJump = useRef<{ date: string; smooth: boolean } | null>(null);
  const pendingShiftDays = useRef(0);
  const extending = useRef(false);
  const autoScrolling = useRef(false);
  const [jumpSeq, setJumpSeq] = useState(0);

  /** The first visible day right now, read from the scroll position (leftDay only updates once scrolling settles). */
  const scrolledLeftDay = useCallback((): string => {
    const el = gridScrollRef.current;
    if (!el || el.clientWidth === 0) return leftDayRef.current;
    return ymd(addDays(parseISO(rangeRef.current.start), Math.round(el.scrollLeft / colRef.current)));
  }, []);

  /** Scroll the grid so `date` is the first visible column (loading days around it as needed). */
  const jumpTo = useCallback((date: string, smooth: boolean) => {
    setRange((r) => ensureRange(r, date, ymd(addDays(parseISO(date), VISIBLE_DAYS - 1))));
    pendingJump.current = { date, smooth };
    setLeftDay(date);
    setJumpSeq((n) => n + 1);
  }, []);

  useLayoutEffect(() => {
    const el = gridScrollRef.current;
    extending.current = false;
    if (!el) return;
    const col = colRef.current;
    if (pendingJump.current) {
      const { date, smooth } = pendingJump.current;
      pendingJump.current = null;
      pendingShiftDays.current = 0;
      const left = differenceInCalendarDays(parseISO(date), parseISO(range.start)) * col;
      if (el.clientWidth > 0) {
        autoScrolling.current = smooth;
        el.scrollTo({ left, behavior: smooth ? "smooth" : "auto" });
      }
    } else if (pendingShiftDays.current) {
      // Days were added or dropped on the left: keep the same days on screen.
      el.scrollLeft += pendingShiftDays.current * col;
      pendingShiftDays.current = 0;
    }
  }, [range, jumpSeq, dayColPx]);

  // Start at "home", and keep the same first day when the column width changes.
  useEffect(() => {
    jumpTo(leftDayRef.current, false);
  }, [dayColPx, jumpTo]);

  useEffect(() => {
    const el = gridScrollRef.current;
    if (!el) return;
    let pointerDown = false;
    let timer = 0;

    /** Add a week on a side when the visible days get close to that end of the range. */
    const extendIfNeeded = (): boolean => {
      if (extending.current || autoScrolling.current || el.clientWidth === 0) return false;
      const col = colRef.current;
      const r = rangeRef.current;
      const firstVisible = el.scrollLeft / col;
      const lastVisible = (el.scrollLeft + el.clientWidth - MEAL_COL_PX) / col;
      if (firstVisible < BUFFER_DAYS / 2) {
        extending.current = true;
        const days = r.days + 7 > MAX_RANGE_DAYS ? r.days : r.days + 7; // drop a week on the right if full
        pendingShiftDays.current += 7;
        setRange({ start: ymd(addDays(parseISO(r.start), -7)), days });
        return true;
      } else if (r.days - lastVisible < BUFFER_DAYS / 2) {
        extending.current = true;
        if (r.days + 7 > MAX_RANGE_DAYS) {
          pendingShiftDays.current -= 7; // drop a week on the left
          setRange({ start: ymd(addDays(parseISO(r.start), 7)), days: r.days });
        } else {
          setRange({ start: r.start, days: r.days + 7 });
        }
        return true;
      }
      return false;
    };

    /** Snap to the nearest day (Next 7 days) or nearest Sunday (Sun–Sat). */
    const snap = (): boolean => {
      const col = colRef.current;
      const unit = modeRef.current === "calendar" ? 7 : 1; // range starts on a Sunday
      const max = el.scrollWidth - el.clientWidth;
      if (max <= 0) return false;
      const cur = el.scrollLeft;
      const target = Math.min(max, Math.max(0, Math.round(cur / (col * unit)) * unit * col));
      if (Math.abs(target - cur) >= 1) {
        autoScrolling.current = true;
        el.scrollTo({ left: target, behavior: "smooth" });
        return true;
      }
      return false;
    };

    /** The header date only changes once the grid has come to rest on a day. */
    const settled = () => {
      autoScrolling.current = false;
      if (pointerDown) return;
      if (extendIfNeeded()) {
        timer = window.setTimeout(settled, 50); // re-check after the new week is laid out
        return;
      }
      if (snap()) return; // the glide's own scroll events bring us back here when it stops
      setLeftDay(scrolledLeftDay());
    };
    const onScroll = () => {
      extendIfNeeded();
      window.clearTimeout(timer);
      timer = window.setTimeout(settled, 150); // after the last scroll event (incl. fling momentum)
    };
    // Any finger or mouse button down anywhere holds back the settle/snap, so the grid never
    // moves under a meal being dragged in from the popular row. A touch on the grid itself
    // also takes over from a programmatic glide.
    const down = () => {
      pointerDown = true;
      window.clearTimeout(timer);
    };
    const downOnGrid = () => {
      autoScrolling.current = false;
    };
    const up = () => {
      if (!pointerDown) return;
      pointerDown = false;
      window.clearTimeout(timer);
      timer = window.setTimeout(settled, 150);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    el.addEventListener("touchstart", downOnGrid, { passive: true });
    el.addEventListener("mousedown", downOnGrid);
    window.addEventListener("touchstart", down, { capture: true, passive: true });
    window.addEventListener("mousedown", down, { capture: true });
    window.addEventListener("touchend", up);
    window.addEventListener("touchcancel", up);
    window.addEventListener("mouseup", up);
    return () => {
      window.clearTimeout(timer);
      el.removeEventListener("scroll", onScroll);
      el.removeEventListener("touchstart", downOnGrid);
      el.removeEventListener("mousedown", downOnGrid);
      window.removeEventListener("touchstart", down, { capture: true });
      window.removeEventListener("mousedown", down, { capture: true });
      window.removeEventListener("touchend", up);
      window.removeEventListener("touchcancel", up);
      window.removeEventListener("mouseup", up);
    };
  }, [scrolledLeftDay]);

  const atHome = leftDay === anchorStr;


  return (
    <>
    <div className="h-full">
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 mb-4">
        <h2 className="text-lg font-semibold">Meals · {format(weekStart, "MMM d")}</h2>
        <div className="flex items-center gap-1">
          <button className="btn-icon w-12 h-12" aria-label="Previous meal week" onClick={() => jumpTo(ymd(addDays(parseISO(scrolledLeftDay()), -7)), true)}>
            <ChevronIcon direction="left" />
          </button>
          <button
            className="btn-ghost min-w-[11rem] gap-1.5"
            onClick={() => {
              // Away from home: go back to it. At home: switch view (and go to the new home).
              if (!atHome) jumpTo(anchorStr, true);
              else {
                const next: WeekMode = weekMode === "rolling" ? "calendar" : "rolling";
                setWeekMode(next);
                jumpTo(anchorFor(next), true);
              }
            }}
          >
            {!atHome ? (
              weekMode === "rolling" ? "Back to today" : "Back to this week"
            ) : (
              <>
                {weekMode === "rolling" ? "Next 7 days" : "This week (Sun–Sat)"}
                <SwapIcon />
              </>
            )}
          </button>
          <button className="btn-icon w-12 h-12" aria-label="Next meal week" onClick={() => jumpTo(ymd(addDays(parseISO(scrolledLeftDay()), 7)), true)}>
            <ChevronIcon direction="right" />
          </button>
        </div>
        <div />
      </div>
      {error && <p role="alert" className="p-3 mb-3 rounded-xl bg-red-50 text-red-700">{error}</p>}
      <div className="md:hidden space-y-4">
        {weekDates.map(day => {
          const date = format(day, "yyyy-MM-dd");
          return <section key={date} className="bg-white rounded-xl border border-gray-200 p-3">
            <h3 className="font-semibold mb-2">{format(day, "EEEE, MMM d")}</h3>
            {visibleMealTimes.map(({ key: mealType, label }) => {
              const slot = slotAt(date, mealType);
              const over = cellOver(date, mealType);
              return <button key={mealType} data-meal-drop={dropAttr(date, mealType)} {...(slot ? dragSource({ kind: "meal", meal: slot }, dragLabel(slot.name, slot.recipeId ?? slot.id, slot.imageUrl)) : {})} className={`w-full min-h-[52px] py-2 text-left border-t border-gray-100 flex gap-3 items-center ${isActiveCell(date, mealType) || over === "ok" ? "bg-skydark-accent-bg text-skydark-accent" : over === "blocked" ? "bg-red-50" : ""} ${isDraggedMeal(slot) ? "opacity-50" : ""}`} onClick={() => cellClick(date, mealType, slot)}>
                <span className="w-20 shrink-0 text-sm text-skydark-text-secondary">{label}</span>
                {slot && (
                  <MealPicture
                    imageUrl={slot.imageUrl}
                    seed={slot.recipeId ?? slot.id}
                    className="w-8 h-8 rounded shrink-0"
                    iconClassName="w-5 h-5"
                  />
                )}
                <span className="min-w-0 break-words font-medium">{slot?.name || "+ Add meal"}</span>
                {slot?.isCustom && <CustomBadge />}
              </button>;
            })}
          </section>;
        })}
      </div>

      <div
        ref={gridScrollRef}
        className="hidden md:block overflow-x-auto overscroll-x-contain bg-white rounded-card shadow-skydark"
      >
        <table
          className="table-fixed border-collapse bg-white"
          style={{ width: MEAL_COL_PX + range.days * dayColPx }}
        >
          <colgroup>
            <col style={{ width: MEAL_COL_PX }} />
            {rangeDates.map((d) => (
              <col key={ymd(d)} style={{ width: dayColPx }} />
            ))}
          </colgroup>
          <thead>
            <tr className="bg-skydark-bg border-b border-gray-200">
              <th className={`p-3 bg-skydark-bg ${PINNED_COL}`} aria-label="Meal" />
              {rangeDates.map((d) => (
                <th
                  key={ymd(d)}
                  data-today={isToday(d) ? "" : undefined}
                  className={`px-2 py-3 text-center text-sm font-semibold ${isToday(d) ? "bg-red-100 text-red-700" : "text-skydark-text"}`}
                >
                  {format(d, "EEEE")}
                  <br />
                  <span className="text-skydark-text-secondary font-normal">
                    {format(d, "MMM d")}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visibleMealTimes.map(({ key: mealType, label }) => (
              <tr key={mealType} className="border-b border-gray-100">
                <td className={`p-3 bg-white text-skydark-text font-medium ${PINNED_COL}`}>{label}</td>
                {rangeDates.map((d) => {
                  const dateStr = format(d, "yyyy-MM-dd");
                  const slot = slotAt(dateStr, mealType);
                  const cellKey = dateStr + "|" + mealType;
                  const drag = slot ? dragSource({ kind: "meal", meal: slot }, dragLabel(slot.name, slot.recipeId ?? slot.id, slot.imageUrl)) : null;
                  const press = pressProps(cellKey);
                  const lit = isActiveCell(dateStr, mealType) || pressed === cellKey;
                  return (
                    <td key={dateStr + mealType} className={`p-2 align-top ${isToday(d) ? "bg-red-100" : ""}`}>
                      <DropTargetMealCell
                        date={dateStr}
                        mealType={mealType}
                        over={cellOver(dateStr, mealType)}
                      >
                        <button
                          type="button"
                          {...drag}
                          style={{
                            ...(drag?.style ?? {}),
                            ...(categoryColor(slot) ? { borderLeft: `5px solid ${categoryColor(slot)}` } : {}),
                          }}
                          onTouchStart={(e) => {
                            press.onTouchStart(e);
                            drag?.onTouchStart(e);
                          }}
                          onMouseDown={(e) => {
                            press.onMouseDown(e);
                            drag?.onMouseDown(e);
                          }}
                          className={`w-full min-h-[60px] rounded-card border-2 border-dashed text-sm transition-colors text-left px-2 py-2 flex items-center gap-2 ${
                            lit
                              ? "border-skydark-accent bg-[#ebf5f9] text-skydark-accent"
                              : "border-gray-200 bg-white text-skydark-text-secondary"
                          } ${isDraggedMeal(slot) ? "opacity-50" : ""}`}
                          onClick={() => cellClick(dateStr, mealType, slot)}
                        >
                          {slot ? (
                            <>
                              <MealPicture
                                imageUrl={slot.imageUrl}
                                seed={slot.recipeId ?? slot.id}
                                className="w-8 h-8 rounded shrink-0"
                                iconClassName="w-5 h-5"
                              />
                              <span className="min-w-0 flex-1 flex flex-col items-start gap-0.5">
                                <span className="text-skydark-text font-medium break-words [overflow-wrap:anywhere] leading-snug">
                                  {slot.name}
                                </span>
                                {slot.isCustom && <CustomBadge className="" />}
                              </span>
                            </>
                          ) : (
                            "+ Add"
                          )}
                        </button>
                      </DropTargetMealCell>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <MealLibraryBoard
        categories={mealCategories}
        recipes={recipes}
        dragPropsFor={(recipe) => dragSource({ kind: "recipe", recipe }, dragLabel(recipe.name, recipe.id, recipe.imageUrl))}
        draggingId={dragging?.kind === "recipe" ? dragging.recipe.id : null}
        selectedId={selectedRecipe?.id ?? null}
        onSelect={setSelectedRecipe}
        onOpen={(recipe) => {
          setSelectedRecipe(null);
          setViewRecipe(recipe);
        }}
        onQuickAdd={skydark?.data?.connection ? handleQuickAdd : undefined}
      />

      {undo && (
        <div className="fixed bottom-24 md:bottom-6 left-1/2 -translate-x-1/2 z-40 flex items-center gap-4 rounded-xl bg-gray-900 text-white px-4 py-3 shadow-lg">
          <span className="text-sm">{undo.message}</span>
          <button
            type="button"
            className="font-semibold text-sky-300 min-h-[40px] px-2"
            onClick={() => {
              const action = undo.action;
              setUndo(null);
              action();
            }}
          >
            Undo
          </button>
        </div>
      )}

      <MealModal
        mealTypeLabel={mealTypeLabel}
        categories={mealCategories}
        open={modalOpen || !!viewRecipe}
        onClose={() => {
          setModalOpen(false);
          setSlotForModal(null);
          setEditSlot(null);
          setViewRecipe(null);
        }}
        slotForModal={slotForModal}
        editSlot={editSlot}
        viewRecipe={viewRecipe}
        recipes={recipes}
        error={error}
        onSave={handleSaveMeal}
        onAssignFromLibrary={handleAssignFromLibrary}
        onRemove={handleRemoveMeal}
        onRemoveFromLibrary={handleRemoveFromLibrary}
        getRecipeUsage={getRecipeUsage}
        onUpdateRecipe={handleUpdateRecipe}
      />
    </div>
    {ghost}
    <PinPrompt {...pinPromptProps} />
    </>
  );
}

function ChevronIcon({ direction }: { direction: "left" | "right" }) {
  return (
    <svg className="w-7 h-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={direction === "left" ? "M15 18l-6-6 6-6" : "M9 18l6-6-6-6"} />
    </svg>
  );
}

/** Small "switch" arrows shown on the week button when tapping it toggles the view. */
function SwapIcon() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 8h13l-3-3M20 16H7l3 3" />
    </svg>
  );
}
