import { useState } from "react";
import type { Connection } from "home-assistant-js-websocket";
import Modal from "../Common/Modal";
import CloseIcon from "../Common/CloseIcon";
import { PencilIcon } from "../Meals/MealIcons";
import MealCategoryModal, { type MealCategoryValues } from "./MealCategoryModal";
import { PROFILE_COLORS } from "../../config/theme";
import {
  serviceAddMealCategory,
  serviceDeleteMealCategory,
  serviceUpdateMealCategory,
  type SkydarkMealCategory,
  type SkydarkMealRecipe,
} from "../../lib/skyDarkApi";

const FALLBACK_COLOR = "#9CA3AF";

interface MealCategorySettingsProps {
  conn: Connection | null;
  categories: SkydarkMealCategory[];
  /** Used to say how many meals a category holds. */
  recipes: SkydarkMealRecipe[];
  /** Called after every change so the app reloads the categories. */
  onChanged: () => Promise<void> | void;
}

function ArrowIcon({ direction }: { direction: "up" | "down" }) {
  return (
    <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={direction === "up" ? "M6 15l6-6 6 6" : "M6 9l6 6 6-6"} />
    </svg>
  );
}

const mealCount = (n: number) => `${n} ${n === 1 ? "meal" : "meals"}`;

/** Add, rename, recolor, reorder and delete the meal library's categories. */
export default function MealCategorySettings({ conn, categories, recipes, onChanged }: MealCategorySettingsProps) {
  const [editing, setEditing] = useState<SkydarkMealCategory | "new" | null>(null);
  const [toDelete, setToDelete] = useState<SkydarkMealCategory | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const counts = new Map<string, number>();
  for (const r of recipes) {
    if (r.category_id) counts.set(r.category_id, (counts.get(r.category_id) ?? 0) + 1);
  }

  const run = async (action: (c: Connection) => Promise<unknown>) => {
    if (!conn) throw new Error("Not connected to Home Assistant.");
    await action(conn);
    await onChanged();
  };

  const message = (err: unknown) =>
    err instanceof Error ? err.message : err && typeof err === "object" && "message" in err ? String((err as { message: unknown }).message) : "Something went wrong. Please try again.";

  /** For the list's own buttons (reorder, delete): show failures under the list. */
  const guarded = async (action: (c: Connection) => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await run(action);
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  };

  const move = (index: number, delta: -1 | 1) => {
    const cat = categories[index];
    void guarded((c) => serviceUpdateMealCategory(c, { category_id: cat.id, position: index + delta }));
  };

  const save = async (values: MealCategoryValues) => {
    try {
      if (editing === "new") {
        await run((c) => serviceAddMealCategory(c, values));
      } else if (editing) {
        const cat = editing;
        await run((c) =>
          serviceUpdateMealCategory(c, {
            category_id: cat.id,
            ...(values.name !== cat.name ? { name: values.name } : {}),
            ...(values.color !== (cat.color ?? FALLBACK_COLOR) ? { color: values.color } : {}),
          })
        );
      }
    } catch (err) {
      throw new Error(message(err));
    }
  };

  const confirmDelete = async () => {
    const cat = toDelete;
    if (!cat) return;
    setToDelete(null);
    await guarded((c) => serviceDeleteMealCategory(c, cat.id));
  };

  const editingCategory = editing && editing !== "new" ? editing : null;
  const usedColors = new Set(categories.map((c) => c.color));
  const defaultColor = PROFILE_COLORS.find((c) => !usedColors.has(c)) ?? PROFILE_COLORS[0];
  const takenNames = categories.filter((c) => c.id !== editingCategory?.id).map((c) => c.name);
  const deleteCount = toDelete ? counts.get(toDelete.id) ?? 0 : 0;

  return (
    <div className="py-3">
      <p className="text-xs text-skydark-text-secondary mb-3">
        Categories group the meal library, one column each, in this order. Deleting a category keeps its meals in the library, uncategorised.
      </p>
      {!conn && (
        <p className="mb-3 rounded-xl bg-gray-50 border border-gray-100 px-3 py-2.5 text-sm text-skydark-text-secondary">
          Categories are stored in Home Assistant, which this panel isn't connected to right now.
        </p>
      )}
      {error && (
        <p role="alert" className="mb-3 p-3 rounded-xl bg-red-50 text-red-700 text-sm">
          {error}
        </p>
      )}
      {categories.length === 0 ? (
        <p className="text-sm text-skydark-text-secondary mb-2">No categories yet.</p>
      ) : (
        <ul className="divide-y divide-gray-100 rounded-xl border border-gray-100">
          {categories.map((cat, i) => (
            <li key={cat.id} className="flex items-center gap-2 pl-3 pr-1 py-1.5">
              <span
                className="w-6 h-6 rounded-full shrink-0 border border-black/10"
                style={{ backgroundColor: cat.color ?? FALLBACK_COLOR }}
                aria-hidden
              />
              <div className="flex-1 min-w-0 px-1">
                <p className="truncate font-medium text-skydark-text">{cat.name}</p>
                <p className="text-xs text-skydark-text-secondary">{mealCount(counts.get(cat.id) ?? 0)}</p>
              </div>
              <button
                type="button"
                onClick={() => move(i, -1)}
                disabled={busy || !conn || i === 0}
                className="btn-icon disabled:opacity-30"
                aria-label={`Move ${cat.name} up`}
              >
                <ArrowIcon direction="up" />
              </button>
              <button
                type="button"
                onClick={() => move(i, 1)}
                disabled={busy || !conn || i === categories.length - 1}
                className="btn-icon disabled:opacity-30"
                aria-label={`Move ${cat.name} down`}
              >
                <ArrowIcon direction="down" />
              </button>
              <button
                type="button"
                onClick={() => setEditing(cat)}
                disabled={busy || !conn}
                className="btn-icon disabled:opacity-30"
                aria-label={`Edit ${cat.name}`}
                title="Rename or change color"
              >
                <PencilIcon className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => setToDelete(cat)}
                disabled={busy || !conn}
                className="btn-icon hover:bg-red-50 hover:text-red-600 disabled:opacity-30"
                aria-label={`Delete ${cat.name}`}
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <button
        type="button"
        onClick={() => setEditing("new")}
        disabled={busy || !conn}
        className="btn-ghost mt-2 -ml-3 text-skydark-accent hover:text-skydark-accent"
      >
        + Add category
      </button>

      <MealCategoryModal
        open={!!editing}
        onClose={() => setEditing(null)}
        category={editingCategory ? { id: editingCategory.id, name: editingCategory.name, color: editingCategory.color ?? FALLBACK_COLOR } : null}
        defaultColor={defaultColor}
        takenNames={takenNames}
        onSave={save}
      />

      <Modal
        open={!!toDelete}
        onClose={() => setToDelete(null)}
        title={toDelete ? `Delete ${toDelete.name}?` : "Delete category"}
        variant="center"
      >
        {toDelete && (
          <div className="space-y-4">
            <p className="text-sm text-skydark-text-secondary">
              {deleteCount > 0
                ? `${mealCount(deleteCount)} in this category will stay in the meal library, uncategorised.`
                : "No meals are in this category."}{" "}
              This can't be undone.
            </p>
            <div className="flex gap-3 justify-end">
              <button type="button" onClick={() => setToDelete(null)} className="btn-secondary">
                Cancel
              </button>
              <button type="button" onClick={() => void confirmDelete()} className="btn-danger">
                Delete
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
