import { useState, useEffect, useMemo, useRef } from "react";
import { format, addDays, startOfDay, startOfWeek, parseISO, isToday } from "date-fns";
import { DndProvider } from "react-dnd";
import { TouchBackend } from "react-dnd-touch-backend";
import MealModal from "../components/Meals/MealModal";
import DraggableMealCard from "../components/Meals/DraggableMealCard";
import DropTargetMealCell from "../components/Meals/DropTargetMealCell";
import { MealPicture } from "../components/Meals/MealIcons";
import PinPrompt from "../components/Common/PinPrompt";
import { useSkydarkDataContext } from "../contexts/SkydarkDataContext";
import { usePinGate } from "../hooks/usePinGate";
import { serviceAddMeal, serviceUpdateMeal, serviceDeleteMeal, serviceDeleteMealRecipe, serviceUpdateMealRecipe, fetchMealRecipeUsage } from "../lib/skyDarkApi";
import { detailsDiffer } from "../lib/mealDiff";
import type { MealSlot, MealRecipe, MealIngredient } from "../types/meals";
import type { SaveMealPayload, PlannedMealsAction, RecipeUsage } from "../components/Meals/MealModal";
import type { SkydarkMeal, SkydarkMealRecipe } from "../lib/skyDarkApi";

const MEAL_TYPES = ["Breakfast", "Lunch", "Dinner", "Snacks"];
const DAYS = 7;
/** Width of each day column in the planner grid (px). Wider than the screen → the grid scrolls sideways. */
const DAY_COL_PX = 160;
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
  }));
}

/** Marks a day that is a custom version of a library meal. */
/** Meal-type column stays put while the days scroll underneath it. */
const PINNED_COL = "sticky left-0 z-10 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.15)]";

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
  /** Weeks forward (+) or back (-) from the current week. */
  const [weekOffset, setWeekOffset] = useState(0);
  // Recomputed each render so the grid follows the date after midnight.
  const todayStr = format(new Date(), "yyyy-MM-dd");
  const weekStartStr = useMemo(() => {
    const today = startOfDay(parseISO(todayStr));
    const base = weekMode === "calendar" ? startOfWeek(today, { weekStartsOn: 0 }) : today;
    return format(addDays(base, weekOffset * 7), "yyyy-MM-dd");
  }, [todayStr, weekMode, weekOffset]);
  const weekStart = useMemo(() => parseISO(weekStartStr), [weekStartStr]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { void skydark?.refetchMeals(weekStartStr, format(addDays(parseISO(weekStartStr), 6), "yyyy-MM-dd")); }, [weekStartStr, skydark?.refetchMeals]);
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

  const handleSaveMeal = (data: SaveMealPayload) => {
    runIfUnlocked("meals", () => doSaveMeal(data));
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
    runIfUnlocked("meals", () => doUpdateRecipe(recipeId, data));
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
    runIfUnlocked("meals", () => doDropFromPopular(recipe, date, mealType));
  };

  const doDropFromPopular = async (recipe: MealRecipe, date: string, mealType: string) => {
    setError(null);
    const conn = skydark?.data?.connection;
    if (conn) {
      try {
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
      return;
    }
    const id = `${date}-${mealType}-${Date.now()}`;
    setLocalMeals((prev) => [...prev, { id, date, mealType, name: recipe.name, ingredients: recipe.ingredients, imageUrl: recipe.imageUrl, instructions: recipe.instructions, recipeId: recipe.id, isCustom: false }]);
  };

  const weekDates = Array.from({ length: DAYS }, (_, i) => addDays(weekStart, i));

  // Grid scrolls sideways. When the week changes, show today's column if it is in
  // this week, otherwise the first day.
  const gridScrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = gridScrollRef.current;
    if (!el) return;
    const todayTh = el.querySelector<HTMLElement>("th[data-today]");
    el.scrollLeft = todayTh ? Math.max(0, todayTh.offsetLeft - MEAL_COL_PX) : 0;
  }, [weekStartStr]);

  const popularMeals = useMemo((): MealRecipe[] => {
    const useCountByRecipeId: Record<string, number> = {};
    recipes.forEach((r) => {
      useCountByRecipeId[r.id] = 0;
    });
    meals.forEach((m) => {
      if (m.recipeId && useCountByRecipeId[m.recipeId] !== undefined) {
        useCountByRecipeId[m.recipeId]++;
      } else if (m.name) {
        const r = recipes.find((rec) => rec.name === m.name);
        if (r) useCountByRecipeId[r.id] = (useCountByRecipeId[r.id] ?? 0) + 1;
      }
    });
    return [...recipes]
      .sort((a, b) => (useCountByRecipeId[b.id] ?? 0) - (useCountByRecipeId[a.id] ?? 0))
      .slice(0, 14);
  }, [meals, recipes]);

  return (
    <DndProvider backend={TouchBackend} options={{ enableMouseEvents: true, delayTouchStart: 250, touchSlop: 12 }}>
    <div className="h-full">
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 mb-4">
        <h2 className="text-lg font-semibold">Meals · {format(weekStart, "MMM d")}</h2>
        <div className="flex items-center gap-1">
          <button className="btn-icon w-12 h-12" aria-label="Previous meal week" onClick={() => setWeekOffset((o) => o - 1)}>
            <ChevronIcon direction="left" />
          </button>
          <button
            className="btn-ghost min-w-[11rem] gap-1.5"
            onClick={() => {
              // Away from the current week: jump back to it. On the current week: switch view.
              if (weekOffset !== 0) setWeekOffset(0);
              else setWeekMode((m) => (m === "rolling" ? "calendar" : "rolling"));
            }}
          >
            {weekOffset !== 0 ? (
              weekMode === "rolling" ? "Back to today" : "Back to this week"
            ) : (
              <>
                {weekMode === "rolling" ? "Next 7 days" : "This week (Sun–Sat)"}
                <SwapIcon />
              </>
            )}
          </button>
          <button className="btn-icon w-12 h-12" aria-label="Next meal week" onClick={() => setWeekOffset((o) => o + 1)}>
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
            {MEAL_TYPES.map(mealType => {
              const slot = meals.find(m => m.date === date && m.mealType === mealType);
              return <button key={mealType} className={`w-full min-h-[52px] py-2 text-left border-t border-gray-100 flex gap-3 items-center ${isActiveCell(date, mealType) ? "bg-skydark-accent-bg text-skydark-accent" : ""}`} onClick={() => slot ? openEditModal(slot) : openAddModal(date, mealType)}>
                <span className="w-20 shrink-0 text-sm text-skydark-text-secondary">{mealType}</span>
                <span className="min-w-0 break-words font-medium">{slot?.name || "+ Add meal"}</span>
                {slot?.isCustom && <CustomBadge />}
              </button>;
            })}
          </section>;
        })}
      </div>

      <div
        ref={gridScrollRef}
        className="hidden md:block overflow-x-auto overscroll-x-contain snap-x snap-mandatory bg-white rounded-card shadow-skydark"
        style={{ scrollPaddingLeft: MEAL_COL_PX }}
      >
        <table
          className="table-fixed border-collapse bg-white min-w-full"
          style={{ width: MEAL_COL_PX + DAYS * DAY_COL_PX }}
        >
          <colgroup>
            <col style={{ width: MEAL_COL_PX }} />
            {weekDates.map((d) => (
              <col key={d.toISOString()} style={{ width: DAY_COL_PX }} />
            ))}
          </colgroup>
          <thead>
            <tr className="bg-skydark-bg border-b border-gray-200">
              <th className={`p-3 bg-skydark-bg ${PINNED_COL}`} aria-label="Meal" />
              {weekDates.map((d) => (
                <th
                  key={d.toISOString()}
                  data-today={isToday(d) ? "" : undefined}
                  className={`snap-start px-2 py-3 text-center text-sm font-semibold ${isToday(d) ? "bg-red-100 text-red-700" : "text-skydark-text"}`}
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
            {MEAL_TYPES.map((mealType) => (
              <tr key={mealType} className="border-b border-gray-100 hover:bg-gray-50">
                <td className={`p-3 bg-white text-skydark-text font-medium ${PINNED_COL}`}>{mealType}</td>
                {weekDates.map((d) => {
                  const dateStr = format(d, "yyyy-MM-dd");
                  const slot = meals.find(
                    (m) => m.date === dateStr && m.mealType === mealType
                  );
                  return (
                    <td key={dateStr + mealType} className={`p-2 align-top ${isToday(d) ? "bg-red-100" : ""}`}>
                      <DropTargetMealCell
                        date={dateStr}
                        mealType={mealType}
                        onDrop={handleDropFromPopular}
                      >
                        <button
                          type="button"
                          className={`w-full min-h-[60px] rounded-card border-2 border-dashed hover:border-skydark-accent hover:bg-[#ebf5f9] text-sm hover:text-skydark-accent transition-colors text-left px-2 py-2 flex items-center gap-2 ${
                            isActiveCell(dateStr, mealType)
                              ? "border-skydark-accent bg-[#ebf5f9] text-skydark-accent"
                              : "border-gray-200 bg-white text-skydark-text-secondary"
                          }`}
                          onClick={() => (slot ? openEditModal(slot) : openAddModal(dateStr, mealType))}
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

      <p className="mt-4 text-sm text-skydark-text-secondary">
        Add meals to plan your week. Click a cell to add or edit. Save meals to the library to
        reuse. Use the Meal prep tab to generate a list from your planned meals.
      </p>

      <h3 className="text-base font-semibold text-skydark-text mt-6 mb-2">
        Most popular meals
      </h3>
      <p className="text-sm text-skydark-text-secondary mb-2">
        On a touchscreen, tap a meal slot and choose from your library. On the weekly grid, hold a meal briefly to drag it into a slot.
      </p>
      <div className="overflow-x-auto pb-2">
        <div className="flex gap-3 min-w-max">
          {popularMeals.map((recipe) => (
            <DraggableMealCard
              key={recipe.id}
              recipe={recipe}
              onRecipeClick={() => setViewRecipe(recipe)}
            />
          ))}
        </div>
      </div>

      <MealModal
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
    <PinPrompt {...pinPromptProps} />
    </DndProvider>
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
