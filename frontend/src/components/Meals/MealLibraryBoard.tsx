/**
 * Meal library shown below the planner grid.
 *
 * Wide screens: one column per category (plus "Other" for uncategorised meals),
 * each scrolling on its own. Narrow screens: category chips above one list.
 * Meals can be dragged onto the grid (hold, then move), or tapped to select and
 * then placed by tapping a grid slot. Tapping a selected meal opens its details.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { MealCategory, MealRecipe } from "../../types/meals";
import type { DragSourceProps } from "./DraggableMealCard";
import { parseSteps } from "../../lib/mealSteps";

export const OTHER_CATEGORY: MealCategory & { color: string } = { id: "", name: "Other", color: "#9CA3AF" };
const STORAGE_HIDDEN = "skydark_meal_library_hidden";

interface MealLibraryBoardProps {
  categories: MealCategory[];
  recipes: MealRecipe[];
  dragPropsFor: (recipe: MealRecipe) => DragSourceProps;
  draggingId?: string | null;
  selectedId?: string | null;
  onSelect: (recipe: MealRecipe | null) => void;
  onOpen: (recipe: MealRecipe) => void;
  /** Add a name-only meal to the library in a category ("" = none). Omitted when offline. */
  onQuickAdd?: (name: string, categoryId: string) => Promise<void> | void;
}

export default function MealLibraryBoard({
  categories,
  recipes,
  dragPropsFor,
  draggingId,
  selectedId,
  onSelect,
  onOpen,
  onQuickAdd,
}: MealLibraryBoardProps) {
  const [hidden, setHidden] = useState(() => {
    try { return localStorage.getItem(STORAGE_HIDDEN) === "1"; } catch { return false; }
  });
  const [chip, setChip] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const boardRef = useRef<HTMLDivElement>(null);
  const [boardHeight, setBoardHeight] = useState(360);

  const toggleHidden = () => {
    setHidden((h) => {
      try { localStorage.setItem(STORAGE_HIDDEN, h ? "0" : "1"); } catch { /* ignore */ }
      return !h;
    });
  };

  const columns = useMemo(() => {
    const known = new Set(categories.map((c) => c.id));
    const byCat = new Map<string, MealRecipe[]>();
    for (const r of [...recipes].sort((a, b) => a.name.localeCompare(b.name))) {
      const key = r.categoryId && known.has(r.categoryId) ? r.categoryId : "";
      const list = byCat.get(key);
      if (list) list.push(r);
      else byCat.set(key, [r]);
    }
    return [...categories, OTHER_CATEGORY].map((c) => ({ category: c, meals: byCat.get(c.id) ?? [] }));
  }, [categories, recipes]);

  // The board fills the screen below the grid; each column scrolls inside it.
  useEffect(() => {
    if (hidden) return;
    const measure = () => {
      const el = boardRef.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top;
      setBoardHeight(Math.max(260, Math.floor(window.innerHeight - top - 24)));
    };
    measure();
    const t = window.setTimeout(measure, 300);
    window.addEventListener("resize", measure);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("resize", measure);
    };
  }, [hidden, recipes.length]);

  const submitAdd = async (categoryId: string) => {
    const name = newName.trim();
    if (name && onQuickAdd) await onQuickAdd(name, categoryId);
    setAdding(null);
    setNewName("");
  };

  const card = (recipe: MealRecipe, color: string) => {
    const drag = dragPropsFor(recipe);
    const selected = selectedId === recipe.id;
    // Under the title: the first line of the instructions (without a typed "1." etc.).
    const firstLine = parseSteps(recipe.instructions)[0];
    return (
      <div
        key={recipe.id}
        {...drag}
        role="button"
        tabIndex={0}
        onClick={() => (selected ? onOpen(recipe) : onSelect(recipe))}
        onKeyDown={(e) => e.key === "Enter" && (selected ? onOpen(recipe) : onSelect(recipe))}
        className={`rounded-lg bg-white px-2.5 py-2 text-sm shadow-sm border-2 cursor-grab select-none ${
          selected ? "border-skydark-accent bg-[#ebf5f9]" : "border-transparent"
        }`}
        style={{ ...drag.style, borderLeft: `4px solid ${color}`, opacity: draggingId === recipe.id ? 0.5 : 1 }}
      >
        <span className="block font-medium text-skydark-text leading-snug break-words">{recipe.name}</span>
        <span className="block text-xs text-skydark-text-secondary mt-0.5 line-clamp-2 break-words">
          {firstLine ?? "No instructions yet"}
        </span>
      </div>
    );
  };

  const addBox = (categoryId: string) =>
    adding === categoryId ? (
      <form
        className="flex flex-col gap-1"
        onSubmit={(e) => {
          e.preventDefault();
          void submitAdd(categoryId);
        }}
      >
        <input
          autoFocus
          className="input-skydark text-sm"
          placeholder="Meal name"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
        />
        <div className="flex gap-1">
          <button type="submit" className="btn-primary flex-1 min-h-[40px] text-sm">Add</button>
          <button type="button" className="btn-ghost flex-1 min-h-[40px] text-sm" onClick={() => setAdding(null)}>
            Cancel
          </button>
        </div>
      </form>
    ) : null;

  const selected = recipes.find((r) => r.id === selectedId);

  return (
    <section className="mt-4">
      <div className="flex flex-wrap items-center gap-3 mb-2">
        <h3 className="text-base font-semibold text-skydark-text">Meal library</h3>
        {selected ? (
          <span className="text-sm text-skydark-accent">
            Tap a slot to place <b>{selected.name}</b> ·{" "}
            <button type="button" className="underline" onClick={() => onSelect(null)}>cancel</button>
          </span>
        ) : (
          !hidden && <span className="text-sm text-skydark-text-secondary">Hold and drag a meal onto the week, or tap it and then tap a slot.</span>
        )}
        <button type="button" className="btn-ghost ml-auto min-h-[40px] text-sm" onClick={toggleHidden}>
          {hidden ? "Show library" : "Hide library"}
        </button>
      </div>

      {!hidden && (
        <>
          {/* Wide screens: one scrolling column per category. */}
          <div
            ref={boardRef}
            className="hidden md:grid gap-3"
            style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))`, height: boardHeight }}
          >
            {columns.map(({ category, meals }) => (
              <div key={category.id || "other"} className="flex flex-col min-h-0 rounded-card bg-gray-100">
                <div
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-t-card text-sm font-semibold text-white"
                  style={{ backgroundColor: category.color || OTHER_CATEGORY.color }}
                >
                  <span className="truncate">{category.name}</span>
                  <span className="opacity-80 font-normal">{meals.length}</span>
                  {onQuickAdd && (
                    <button
                      type="button"
                      className="ml-auto w-8 h-8 -my-1 rounded-full text-lg leading-none hover:bg-white/20"
                      aria-label={`Add a meal to ${category.name}`}
                      onClick={() => {
                        setAdding(category.id);
                        setNewName("");
                      }}
                    >
                      +
                    </button>
                  )}
                </div>
                <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-2 flex flex-col gap-2">
                  {addBox(category.id)}
                  {meals.map((r) => card(r, category.color || OTHER_CATEGORY.color || "#9CA3AF"))}
                  {!meals.length && adding !== category.id && (
                    <p className="text-xs text-skydark-text-secondary px-1">No meals yet.</p>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Narrow screens: category chips above a single list. */}
          <div className="md:hidden">
            <div className="flex gap-2 overflow-x-auto pb-2">
              {[{ id: null as string | null, name: "All", color: "#374151" }, ...columns.map((c) => c.category)].map((c) => (
                <button
                  key={c.id ?? "all"}
                  type="button"
                  onClick={() => setChip(c.id)}
                  className="shrink-0 rounded-full px-3 min-h-[36px] text-sm font-medium border-2"
                  style={
                    chip === c.id
                      ? { backgroundColor: c.color || OTHER_CATEGORY.color, borderColor: c.color || OTHER_CATEGORY.color, color: "white" }
                      : { borderColor: c.color || OTHER_CATEGORY.color }
                  }
                >
                  {c.name}
                </button>
              ))}
            </div>
            <div className="flex flex-col gap-2">
              {columns
                .filter((c) => chip === null || c.category.id === chip)
                .flatMap((c) => c.meals.map((r) => card(r, c.category.color || OTHER_CATEGORY.color || "#9CA3AF")))}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
