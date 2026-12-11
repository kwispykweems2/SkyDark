import { useState, useMemo, useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { format, addDays } from "date-fns";
import PinPrompt from "../components/Common/PinPrompt";
import { useAppContext } from "../contexts/AppContext";
import { useSkydarkDataContext } from "../contexts/SkydarkDataContext";
import type { MealSlot } from "../types/meals";
import { isMealTimeHidden, mealTimeLabel } from "../lib/mealTimes";
import type { ShoppingListItem } from "../types/shopping";

const STORAGE_MEALS = "skydark_meals";
const STORAGE_SHOPPING_CHECKED = "skydark_shopping_checked";

const STORAGE_LAYOUT = "skydark_mealprep_layout";

type TabId = "meals" | "ingredients";

/** Layout options being trialled on the kiosk. Remove the losers once one is picked. */
type LayoutId = "list" | "tiles" | "grouped";

const LAYOUTS: { id: LayoutId; label: string }[] = [
  { id: "list", label: "List" },
  { id: "tiles", label: "Tiles" },
  { id: "grouped", label: "Grouped" },
];

const MEAL_TYPE_ORDER = ["breakfast", "lunch", "dinner", "snacks"];

function mealTypeRank(mealType: string): number {
  const i = MEAL_TYPE_ORDER.indexOf(mealType.toLowerCase());
  return i === -1 ? MEAL_TYPE_ORDER.length : i;
}

function loadLayout(): LayoutId {
  const raw = localStorage.getItem(STORAGE_LAYOUT);
  return raw === "tiles" || raw === "grouped" ? raw : "list";
}

/** Parse "2", "1.5", "1/2", "1 1/2" into a number; null when not numeric. */
function parseQuantity(q: string): number | null {
  const t = q.trim();
  if (!t) return null;
  const mixed = t.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixed) return Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]);
  const frac = t.match(/^(\d+)\/(\d+)$/);
  if (frac) return Number(frac[1]) / Number(frac[2]);
  return /^\d*\.?\d+$/.test(t) ? Number(t) : null;
}

function formatNumber(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
}

/** "3 cups + 2 tbsp + a pinch": adds numeric amounts that share a unit. */
function quantitySummary(items: { quantity: string; unit: string }[]): string {
  const totals = new Map<string, { unit: string; total: number }>();
  const other: string[] = [];
  items.forEach(({ quantity, unit }) => {
    const n = parseQuantity(quantity);
    if (n === null) {
      const text = `${quantity} ${unit}`.trim();
      if (text) other.push(text);
      return;
    }
    const key = unit.toLowerCase();
    const cur = totals.get(key);
    if (cur) cur.total += n;
    else totals.set(key, { unit, total: n });
  });
  const parts = Array.from(totals.values()).map(({ unit, total }) =>
    `${formatNumber(total)} ${unit}`.trim()
  );
  return [...parts, ...other].join(" + ");
}

function Chevron({ open }: { open: boolean }) {
  return (
    <span
      className={`shrink-0 text-skydark-text-secondary transition-transform ${open ? "rotate-180" : ""}`}
      aria-hidden
    >
      ▼
    </span>
  );
}

function CheckCircle({ on, partial = false }: { on: boolean; partial?: boolean }) {
  const filled = on || partial;
  return (
    <span
      className="w-6 h-6 rounded-full border-2 flex items-center justify-center"
      style={{
        borderColor: filled ? "#9EE5CC" : "#D1D5DB",
        backgroundColor: on ? "#9EE5CC" : "white",
      }}
    >
      {on && <span className="text-white text-sm font-bold">✓</span>}
      {!on && partial && <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: "#9EE5CC" }} />}
    </span>
  );
}

function MealIngredientList({ meal }: { meal: MealSlot }) {
  if (!meal.ingredients?.length) {
    return <p className="text-sm text-skydark-text-secondary">No ingredients for this meal.</p>;
  }
  return (
    <ul className="space-y-1.5">
      {meal.ingredients.map((ing, idx) => (
        <li key={idx} className="flex items-baseline justify-between gap-3 text-sm text-skydark-text">
          <span className="font-medium min-w-0">{ing.name.trim()}</span>
          {(ing.quantity?.trim() || ing.unit?.trim()) && (
            <span className="text-skydark-text-secondary shrink-0">
              {ing.quantity?.trim()} {ing.unit?.trim()}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

interface GroupedIngredientItem {
  id: string;
  mealName: string;
  quantity: string;
  unit: string;
}

interface GroupedIngredient {
  displayName: string;
  items: GroupedIngredientItem[];
}

function loadMeals(): MealSlot[] {
  try {
    const raw = localStorage.getItem(STORAGE_MEALS);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return [];
}

function loadChecked(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(STORAGE_SHOPPING_CHECKED);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return {};
}

function parseIngredients(raw: unknown): MealSlot["ingredients"] {
  if (!raw) return undefined;
  if (Array.isArray(raw)) {
    return raw.map((i: { name?: string; quantity?: string; unit?: string }) => ({
      name: i.name ?? "",
      quantity: i.quantity ?? "",
      unit: i.unit ?? "",
    }));
  }
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parseIngredients(parsed);
    } catch {
      return [{ name: raw, quantity: "", unit: "" }];
    }
  }
  return undefined;
}

function skydarkMealsToSlots(rows: { id: string; name: string; meal_date: string; meal_type: string; ingredients?: unknown }[]): MealSlot[] {
  return rows.map((m) => ({
    id: m.id,
    date: m.meal_date,
    mealType: m.meal_type,
    name: m.name,
    ingredients: parseIngredients(m.ingredients),
  }));
}

export default function ShoppingView() {
  const location = useLocation();
  const skydark = useSkydarkDataContext();
  const { isFeatureLocked, verifyPin } = useAppContext();
  const [localMeals, setLocalMeals] = useState<MealSlot[]>(loadMeals());

  const serverMeals = useMemo(() => {
    if (!skydark?.data?.connection || !skydark.data.meals) return [];
    return skydarkMealsToSlots(skydark.data.meals);
  }, [skydark?.data?.connection, skydark?.data?.meals]);

  const meals = skydark?.data?.connection ? serverMeals : localMeals;

  /** Planned meal id -> its library meal's category (for labels). */
  const mealCategory = useMemo(() => {
    const out = new Map<string, { name: string; color: string }>();
    const data = skydark?.data;
    if (!data?.connection) return out;
    const cats = new Map((data.mealCategories ?? []).map((c) => [c.id, c]));
    const recipeCat = new Map((data.recipes ?? []).map((r) => [r.id, r.category_id ?? ""]));
    for (const m of data.meals ?? []) {
      const cat = cats.get(recipeCat.get(m.meal_recipe_id ?? "") ?? "");
      if (cat) out.set(m.id, { name: cat.name, color: cat.color ?? "#9CA3AF" });
    }
    return out;
  }, [skydark?.data]);
  const [showPinPrompt, setShowPinPrompt] = useState(false);
  const pendingActionRef = useRef<(() => void) | null>(null);

  const runAfterPin = (action: () => void) => {
    pendingActionRef.current = action;
    setShowPinPrompt(true);
  };

  const handlePinVerify = (pin: string): boolean => {
    if (!verifyPin(pin)) return false;
    pendingActionRef.current?.();
    pendingActionRef.current = null;
    setShowPinPrompt(false);
    return true;
  };
  const [startDate, setStartDate] = useState(() =>
    format(addDays(new Date(), 1), "yyyy-MM-dd")
  );
  const [endDate, setEndDate] = useState(() =>
    format(addDays(new Date(), 7), "yyyy-MM-dd")
  );
  const [checked, setChecked] = useState<Record<string, boolean>>(loadChecked);
  const [activeTab, setActiveTab] = useState<TabId>("meals");
  const [expandedMealId, setExpandedMealId] = useState<string | null>(null);
  const [expandedIngredientKey, setExpandedIngredientKey] = useState<string | null>(null);
  const [layout, setLayout] = useState<LayoutId>(loadLayout);

  useEffect(() => {
    if (location.pathname === "/shopping" && !skydark?.data?.connection) setLocalMeals(loadMeals());
  }, [location.pathname]);

  useEffect(() => {
    localStorage.setItem(STORAGE_SHOPPING_CHECKED, JSON.stringify(checked));
  }, [checked]);

  // Hidden meal times (Settings > Meals) are left out of the shopping list, but their planned meals are kept.
  const mealTimeSettings = skydark?.data?.config?.meal_times;
  const mealTypeLabel = (mealType: string) => mealTimeLabel(mealTimeSettings, mealType);

  const mealsInRange = useMemo((): MealSlot[] => {
    return meals
      .filter((m) => m.date >= startDate && m.date <= endDate && !isMealTimeHidden(mealTimeSettings, m.mealType))
      .sort((a, b) => a.date.localeCompare(b.date) || mealTypeRank(a.mealType) - mealTypeRank(b.mealType));
  }, [meals, startDate, endDate, mealTimeSettings]);

  const shoppingList = useMemo((): ShoppingListItem[] => {
    const list: ShoppingListItem[] = [];
    mealsInRange.forEach((m) => {
      if (!m.ingredients?.length) return;
      m.ingredients.forEach((ing, idx) => {
        if (!ing.name?.trim()) return;
        const id = `${m.id}-${idx}`;
        list.push({
          id,
          name: ing.name.trim(),
          quantity: ing.quantity?.trim() ?? "",
          unit: ing.unit?.trim() ?? "",
          meal_date: m.date,
          meal_name: m.name,
          meal_type: m.mealType,
          checked: checked[id] ?? false,
        });
      });
    });
    return list;
  }, [mealsInRange, checked]);

  const groupedIngredients = useMemo((): GroupedIngredient[] => {
    const map = new Map<string, { displayName: string; items: GroupedIngredientItem[] }>();
    mealsInRange.forEach((m) => {
      if (!m.ingredients?.length) return;
      m.ingredients.forEach((ing, idx) => {
        const nameTrimmed = ing.name?.trim();
        if (!nameTrimmed) return;
        const key = nameTrimmed.toLowerCase();
        const id = `${m.id}-${idx}`;
        const item: GroupedIngredientItem = {
          id,
          mealName: m.name,
          quantity: ing.quantity?.trim() ?? "",
          unit: ing.unit?.trim() ?? "",
        };
        const existing = map.get(key);
        if (existing) {
          existing.items.push(item);
        } else {
          map.set(key, { displayName: nameTrimmed, items: [item] });
        }
      });
    });
    return Array.from(map.values());
  }, [mealsInRange]);

  const setItems = (ids: string[], value: boolean) => {
    const apply = () =>
      setChecked((prev) => {
        const next = { ...prev };
        ids.forEach((id) => {
          next[id] = value;
        });
        return next;
      });
    if (isFeatureLocked("mealprep")) {
      runAfterPin(apply);
      return;
    }
    apply();
  };

  const toggleItem = (id: string) => setItems([id], !checked[id]);

  const toggleGroup = (group: GroupedIngredient) => {
    const ids = group.items.map((i) => i.id);
    setItems(ids, !ids.every((id) => checked[id]));
  };

  const toggleExpanded = (mealId: string) => {
    setExpandedMealId((prev) => (prev === mealId ? null : mealId));
  };

  const toggleExpandedIngredient = (key: string) => {
    setExpandedIngredientKey((prev) => (prev === key ? null : key));
  };

  const chooseLayout = (id: LayoutId) => {
    setLayout(id);
    localStorage.setItem(STORAGE_LAYOUT, id);
  };

  const mealsByDay = useMemo(() => {
    const days: { date: string; meals: MealSlot[] }[] = [];
    mealsInRange.forEach((m) => {
      const last = days[days.length - 1];
      if (last && last.date === m.date) last.meals.push(m);
      else days.push({ date: m.date, meals: [m] });
    });
    return days;
  }, [mealsInRange]);

  const sortedGroups = useMemo(
    () => [...groupedIngredients].sort((a, b) => a.displayName.localeCompare(b.displayName)),
    [groupedIngredients]
  );

  const boughtCount = shoppingList.filter((i) => i.checked).length;

  const dayLabel = (date: string) => format(new Date(date + "T12:00:00"), "EEE, MMM d");

  /* ---------- Meals tab ---------- */

  const renderMealRow = (meal: MealSlot) => {
    const isExpanded = expandedMealId === meal.id;
    return (
      <li key={meal.id} className="rounded-card bg-white shadow-skydark overflow-hidden">
        <button
          type="button"
          onClick={() => toggleExpanded(meal.id)}
          className="w-full flex items-center justify-between gap-2 p-3 min-h-[44px] text-left hover:bg-gray-50 transition-colors"
        >
          <span className="font-medium text-skydark-text truncate">{meal.name}</span>
          <span className="flex items-center gap-2 shrink-0">
            <span className="text-sm text-skydark-text-secondary">
              {dayLabel(meal.date)} · {mealTypeLabel(meal.mealType)}
            </span>
            <Chevron open={isExpanded} />
          </span>
        </button>
        {isExpanded && (
          <div className="border-t border-gray-100 bg-gray-50/50 px-3 py-3">
            <MealIngredientList meal={meal} />
          </div>
        )}
      </li>
    );
  };

  const renderMealTile = (meal: MealSlot, showDate: boolean, extraClass = "") => {
    const isExpanded = expandedMealId === meal.id;
    const count = meal.ingredients?.length ?? 0;
    return (
      <li key={meal.id} className={`rounded-card bg-white shadow-skydark overflow-hidden ${extraClass}`}>
        <button
          type="button"
          onClick={() => toggleExpanded(meal.id)}
          className="w-full flex flex-col gap-1 p-3 min-h-[44px] text-left hover:bg-gray-50 transition-colors"
        >
          <span className="flex items-center justify-between gap-2 text-xs font-medium uppercase tracking-wide text-skydark-text-secondary">
            <span>{showDate ? `${dayLabel(meal.date)} · ${mealTypeLabel(meal.mealType)}` : mealTypeLabel(meal.mealType)}</span>
            {mealCategory.get(meal.id) && (
              <span
                className="rounded-full px-2 py-0.5 normal-case tracking-normal text-white"
                style={{ backgroundColor: mealCategory.get(meal.id)!.color }}
              >
                {mealCategory.get(meal.id)!.name}
              </span>
            )}
          </span>
          <span className="font-medium text-skydark-text line-clamp-2">{meal.name}</span>
          <span className="flex items-center justify-between gap-2 text-sm text-skydark-text-secondary">
            <span>
              {count} {count === 1 ? "ingredient" : "ingredients"}
            </span>
            <Chevron open={isExpanded} />
          </span>
        </button>
        {isExpanded && (
          <div className="border-t border-gray-100 bg-gray-50/50 px-3 py-3">
            <MealIngredientList meal={meal} />
          </div>
        )}
      </li>
    );
  };

  const renderMeals = () => {
    if (layout === "tiles") {
      return (
        <ul
          className="grid gap-3 items-start"
          style={{ gridTemplateColumns: "repeat(auto-fill, minmax(15rem, 1fr))" }}
        >
          {mealsInRange.map((m) => renderMealTile(m, true))}
        </ul>
      );
    }
    if (layout === "grouped") {
      return (
        <div className="space-y-4">
          {mealsByDay.map((day) => (
            <section key={day.date}>
              <h3 className="text-sm font-semibold text-skydark-text mb-2">
                {format(new Date(day.date + "T12:00:00"), "EEEE, MMM d")}
              </h3>
              <ul className="flex flex-wrap items-start gap-3">
                {day.meals.map((m) => renderMealTile(m, false, "w-64"))}
              </ul>
            </section>
          ))}
        </div>
      );
    }
    return <ul className="space-y-2 max-w-2xl">{mealsInRange.map(renderMealRow)}</ul>;
  };

  /* ---------- Total ingredients tab ---------- */

  const renderGroupItems = (group: GroupedIngredient) => (
    <div className="border-t border-gray-100 bg-gray-50/50">
      <ul className="divide-y divide-gray-100">
        {group.items.map((item) => (
          <li key={item.id} className="flex items-center gap-3 px-3 py-2 hover:bg-gray-50/80">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                toggleItem(item.id);
              }}
              className="btn-check"
              aria-label={checked[item.id] ? "Mark not bought" : "Mark bought"}
            >
              <CheckCircle on={!!checked[item.id]} />
            </button>
            <div className="flex-1 min-w-0 flex items-baseline justify-between gap-2">
              <span
                className={
                  checked[item.id]
                    ? "line-through text-skydark-text-secondary text-sm truncate"
                    : "text-skydark-text text-sm truncate"
                }
              >
                {item.mealName}
              </span>
              {(item.quantity || item.unit) && (
                <span className="text-skydark-text-secondary text-sm shrink-0">
                  {item.quantity} {item.unit}
                </span>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );

  const renderGroupCard = (group: GroupedIngredient, extraClass = "") => {
    const key = group.displayName.toLowerCase();
    const isExpanded = expandedIngredientKey === key;
    const summary = quantitySummary(group.items);
    const allBought = group.items.every((i) => checked[i.id]);
    return (
      <div key={key} className={`rounded-card bg-white shadow-skydark overflow-hidden ${extraClass}`}>
        <button
          type="button"
          onClick={() => toggleExpandedIngredient(key)}
          className="w-full flex items-center justify-between gap-2 p-3 min-h-[44px] text-left hover:bg-gray-50 transition-colors"
        >
          <span className="min-w-0 flex flex-col">
            <span
              className={`font-semibold truncate ${
                allBought ? "line-through text-skydark-text-secondary" : "text-skydark-text"
              }`}
            >
              {group.displayName}
            </span>
            {summary && <span className="text-sm text-skydark-text-secondary truncate">{summary}</span>}
          </span>
          <span className="flex items-center gap-2 shrink-0">
            <span className="text-sm text-skydark-text-secondary">
              {group.items.length} {group.items.length === 1 ? "meal" : "meals"}
            </span>
            <Chevron open={isExpanded} />
          </span>
        </button>
        {isExpanded && renderGroupItems(group)}
      </div>
    );
  };

  const renderChecklistRow = (group: GroupedIngredient) => {
    const key = group.displayName.toLowerCase();
    const isExpanded = expandedIngredientKey === key;
    const summary = quantitySummary(group.items);
    const boughtInGroup = group.items.filter((i) => checked[i.id]).length;
    const allBought = boughtInGroup === group.items.length;
    return (
      <div
        key={key}
        className="rounded-card bg-white shadow-skydark overflow-hidden mb-2"
        style={{ breakInside: "avoid" }}
      >
        <div className="flex items-center gap-2 pl-2 pr-3">
          <button
            type="button"
            onClick={() => toggleGroup(group)}
            className="btn-check"
            aria-label={allBought ? "Mark not bought" : "Mark bought"}
          >
            <CheckCircle on={allBought} partial={boughtInGroup > 0} />
          </button>
          <button
            type="button"
            onClick={() => toggleExpandedIngredient(key)}
            className="flex-1 min-w-0 flex items-center justify-between gap-2 py-2 min-h-[44px] text-left"
          >
            <span className="min-w-0 flex flex-col">
              <span
                className={`font-medium truncate ${
                  allBought ? "line-through text-skydark-text-secondary" : "text-skydark-text"
                }`}
              >
                {group.displayName}
              </span>
              {summary && <span className="text-xs text-skydark-text-secondary truncate">{summary}</span>}
            </span>
            <span className="flex items-center gap-2 shrink-0 text-xs text-skydark-text-secondary">
              {group.items.length > 1 && <span>×{group.items.length}</span>}
              <Chevron open={isExpanded} />
            </span>
          </button>
        </div>
        {isExpanded && renderGroupItems(group)}
      </div>
    );
  };

  const renderIngredients = () => {
    if (layout === "tiles") {
      return (
        <div
          className="grid gap-3 items-start"
          style={{ gridTemplateColumns: "repeat(auto-fill, minmax(15rem, 1fr))" }}
        >
          {sortedGroups.map((g) => renderGroupCard(g))}
        </div>
      );
    }
    if (layout === "grouped") {
      return (
        <div style={{ columnWidth: "17rem", columnGap: "0.75rem" }}>
          {sortedGroups.map(renderChecklistRow)}
        </div>
      );
    }
    return <div className="space-y-2 max-w-xl">{sortedGroups.map((g) => renderGroupCard(g))}</div>;
  };

  return (
    <>
    <div className="h-full">
      <h2 className="text-lg font-semibold text-skydark-text mb-4">Meal prep list</h2>
      <p className="text-sm text-skydark-text-secondary mb-4">
        Ingredients from your planned meals. Set the date range and add meals in the Meals tab.
      </p>

      <div className="flex flex-wrap items-end gap-3 mb-4">
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium text-skydark-text-secondary">From</span>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="input-skydark"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium text-skydark-text-secondary">To</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="input-skydark"
          />
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex gap-1 p-1 rounded-xl bg-gray-100 w-fit max-w-full">
          <button
            type="button"
            onClick={() => setActiveTab("meals")}
            className={`btn-segment ${
              activeTab === "meals"
                ? "bg-white text-skydark-text shadow-sm"
                : "text-skydark-text-secondary hover:text-skydark-text"
            }`}
          >
            Meals
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("ingredients")}
            className={`btn-segment ${
              activeTab === "ingredients"
                ? "bg-white text-skydark-text shadow-sm"
                : "text-skydark-text-secondary hover:text-skydark-text"
            }`}
          >
            Total ingredients
          </button>
        </div>

        {/* Temporary layout picker while trying options on the kiosk. */}
        <div className="flex items-center gap-2">
          <span className="text-sm text-skydark-text-secondary">Layout</span>
          <div className="flex gap-1 p-1 rounded-xl bg-gray-100">
            {LAYOUTS.map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => chooseLayout(l.id)}
                className={`btn-segment ${
                  layout === l.id
                    ? "bg-white text-skydark-text shadow-sm"
                    : "text-skydark-text-secondary hover:text-skydark-text"
                }`}
              >
                {l.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {activeTab === "meals" &&
        (mealsInRange.length === 0 ? (
          <div className="rounded-card bg-white shadow-skydark p-8 text-center text-skydark-text-secondary max-w-xl">
            No meals in this date range. Add meals in the Meals tab.
          </div>
        ) : (
          renderMeals()
        ))}

      {activeTab === "ingredients" &&
        (shoppingList.length === 0 ? (
          <div className="rounded-card bg-white shadow-skydark p-8 text-center text-skydark-text-secondary max-w-xl">
            No ingredients in this date range. Add meals with ingredients in the Meals tab.
          </div>
        ) : (
          <>
            <p className="text-sm text-skydark-text-secondary mb-3">
              {sortedGroups.length} {sortedGroups.length === 1 ? "ingredient" : "ingredients"} · {boughtCount} of{" "}
              {shoppingList.length} bought
            </p>
            {renderIngredients()}
          </>
        ))}
    </div>
    <PinPrompt
      open={showPinPrompt}
      onClose={() => { setShowPinPrompt(false); pendingActionRef.current = null; }}
      onVerify={handlePinVerify}
      title="Enter PIN"
    />
  </>
  );
}
