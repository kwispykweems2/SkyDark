import { useEffect, useState } from "react";
import Modal from "../Common/Modal";
import { PROFILE_COLORS } from "../../config/theme";

export interface MealCategoryValues {
  name: string;
  color: string;
}

interface MealCategoryModalProps {
  open: boolean;
  onClose: () => void;
  /** Null adds a new category; otherwise the category being edited. */
  category: { id: string; name: string; color: string } | null;
  /** Colour offered first for a new category (one not already in use). */
  defaultColor: string;
  /** Names of the other categories, to stop two categories sharing a name. */
  takenNames: string[];
  /** Resolve when saved (the dialog then closes); reject with an Error to show its message. */
  onSave: (values: MealCategoryValues) => Promise<void>;
}

/** Add or edit a meal category: its name and colour. */
export default function MealCategoryModal({
  open,
  onClose,
  category,
  defaultColor,
  takenNames,
  onSave,
}: MealCategoryModalProps) {
  const [name, setName] = useState("");
  const [color, setColor] = useState(defaultColor);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(category?.name ?? "");
    setColor(category?.color ?? defaultColor);
    setSaving(false);
    setError(null);
    // Only reset when the dialog opens or switches category, not when the colour default shifts underneath it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, category?.id]);

  const trimmed = name.trim();
  const duplicate = takenNames.some((n) => n.trim().toLowerCase() === trimmed.toLowerCase());
  const unchanged = !!category && trimmed === category.name && color === category.color;
  const canSave = !!trimmed && !duplicate && !unchanged && !saving;
  // A colour set elsewhere (e.g. a seeded category) may not be in the palette; keep it selectable.
  const swatches = category?.color && !PROFILE_COLORS.includes(category.color) ? [category.color, ...PROFILE_COLORS] : PROFILE_COLORS;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSave) return;
    setSaving(true);
    setError(null);
    try {
      await onSave({ name: trimmed, color });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save. Please try again.");
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={category ? "Edit category" : "Add category"} variant="slideRight">
      <form onSubmit={submit} className="flex flex-col min-h-full">
        <div className="space-y-6 flex-1">
          {error && (
            <p role="alert" className="p-3 rounded-xl bg-red-50 text-red-700 text-sm">
              {error}
            </p>
          )}
          <div>
            <label htmlFor="meal-category-name" className="block text-sm font-medium text-skydark-text mb-1.5">
              Name
            </label>
            <input
              id="meal-category-name"
              type="text"
              value={name}
              maxLength={40}
              onChange={(e) => setName(e.target.value)}
              className="input-skydark"
              placeholder="e.g. Pasta"
              autoFocus={!category}
            />
            {duplicate && (
              <p role="alert" className="mt-1.5 text-xs text-red-600">
                There is already a category with this name.
              </p>
            )}
          </div>
          <div>
            <span className="block text-sm font-medium text-skydark-text mb-2">Color</span>
            <div className="grid grid-cols-5 gap-3">
              {swatches.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className="aspect-square w-full max-w-[56px] rounded-full border-2 border-white shadow-sm transition-transform hover:scale-105 mx-auto"
                  style={{
                    backgroundColor: c,
                    boxShadow: color === c ? "0 0 0 2px white, 0 0 0 4px #2B3A4A" : undefined,
                  }}
                  aria-label={`Color ${c}`}
                  aria-pressed={color === c}
                />
              ))}
            </div>
          </div>
        </div>
        <div className="pt-6 pb-2 shrink-0">
          <button type="submit" disabled={!canSave} className="btn-primary w-full">
            {category ? "Save" : "Add"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
