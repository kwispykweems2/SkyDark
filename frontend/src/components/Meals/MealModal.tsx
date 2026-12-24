import { useState, useEffect, useRef, useMemo } from "react";
import { format, parseISO } from "date-fns";
import Modal, { PANEL_RESIZE_MS } from "../Common/Modal";
import CloseIcon from "../Common/CloseIcon";
import { PencilIcon, MealPicture } from "./MealIcons";
import MealCookView, { WIDE_COL, WIDE_COL1, WIDE_GRID, type IngredientNote } from "./MealCookView";
import type { MealCategory, MealIngredient, MealRecipe, MealSlot } from "../../types/meals";
import {
  applyToLibrary,
  detailsDiffer,
  diffIngredient,
  ingredientKey,
  instructionsDiffer,
  libraryIndex,
  missingFromDay,
  namesDiffer,
  type MealDetails,
} from "../../lib/mealDiff";

export type SaveMealPayload = {
  name: string;
  ingredients: MealIngredient[];
  saveToLibrary: boolean;
  updateLibrary?: boolean;
  /** Library meal as it should be after Save (when changes are sent to the library). */
  libraryUpdate?: MealDetails;
  imageUrl?: string;
  instructions?: string;
  slotId?: string;
  /** Set only when the library meal's category was changed: [recipe id, category id or ""]. */
  categoryChange?: { recipeId: string; categoryId: string };
  /** Category chosen for a meal that is being added to the library (not one already in it). */
  newCategoryId?: string;
};

export type RecipeUsage = {
  total: number;
  custom: number;
  firstDate?: string | null;
  lastDate?: string | null;
};

export type PlannedMealsAction = "keep" | "delete";

interface MealModalProps {
  open: boolean;
  onClose: () => void;
  error?: string | null;
  /** Name to show for a stored meal type (meal times can be renamed in Settings). */
  mealTypeLabel?: (mealType: string) => string;
  /** When adding to a slot. */
  slotForModal: { date: string; mealType: string } | null;
  /** When editing an existing slot. */
  editSlot: MealSlot | null;
  /** When viewing a recipe from library (e.g. click on popular meal). */
  viewRecipe: MealRecipe | null;
  recipes: MealRecipe[];
  onSave: (data: SaveMealPayload) => void;
  onAssignFromLibrary: (recipe: MealRecipe) => void;
  /** Remove meal from the day (view mode). */
  onRemove?: (slotId: string) => void;
  /** Delete a library meal; plannedMeals says what happens to days that use it. */
  onRemoveFromLibrary?: (recipeId: string, plannedMeals: PlannedMealsAction) => void;
  /** How many planned meals use a library meal. */
  getRecipeUsage?: (recipeId: string) => Promise<RecipeUsage>;
  /** Update a library recipe (when editing from view recipe). */
  onUpdateRecipe?: (recipeId: string, data: SaveMealPayload) => void;
  /** Library categories (category picker shown for library meals). */
  categories?: MealCategory[];
}

const emptyIngredient: MealIngredient = { name: "", quantity: "", unit: "" };

// Highlight styles for differences from the library meal.
const DIFF_ROW = "bg-amber-50 ring-1 ring-amber-300";
const DIFF_FIELD = "!border-amber-400 !bg-amber-50 !text-amber-900 font-semibold";

function filterRecipes(recipes: MealRecipe[], query: string): MealRecipe[] {
  const q = query.trim().toLowerCase();
  if (!q) return recipes;
  return recipes.filter((r) => r.name.toLowerCase().includes(q));
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const fmtDate = (d?: string | null) => {
  if (!d) return "";
  try {
    return format(parseISO(d), "MMM d, yyyy");
  } catch {
    return d;
  }
};
const qtyText = (i?: MealIngredient) => [i?.quantity, i?.unit].map((s) => (s ?? "").trim()).filter(Boolean).join(" ") || "no amount";

function LinkButton({ onClick, children, danger }: { onClick: () => void; children: React.ReactNode; danger?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`underline underline-offset-2 font-medium min-h-[32px] px-1 ${danger ? "text-red-600" : "text-skydark-accent"}`}
    >
      {children}
    </button>
  );
}

export default function MealModal({
  open,
  onClose,
  error,
  mealTypeLabel = (mealType) => mealType,
  slotForModal,
  editSlot,
  viewRecipe,
  recipes,
  onSave,
  onAssignFromLibrary,
  onRemove,
  onRemoveFromLibrary,
  getRecipeUsage,
  onUpdateRecipe,
  categories = [],
}: MealModalProps) {
  const isEdit = !!editSlot;
  const isViewRecipe = !!viewRecipe && !editSlot && !slotForModal;
  const [viewMode, setViewMode] = useState(true);
  const [viewRecipeViewMode, setViewRecipeViewMode] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [showAddForm, setShowAddForm] = useState(false);
  const [name, setName] = useState("");
  const [ingredients, setIngredients] = useState<MealIngredient[]>([{ ...emptyIngredient }]);
  const [instructions, setInstructions] = useState("");
  const [saveToLibrary, setSaveToLibrary] = useState(false);
  const [updateLibrary, setUpdateLibrary] = useState(false);
  /** Differences the user chose to send to the library on Save ("name", "instructions", "ing:<key>"). */
  const [staged, setStaged] = useState<Set<string>>(new Set());
  const [imageUrl, setImageUrl] = useState<string | undefined>(undefined);
  const [categoryId, setCategoryId] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [usage, setUsage] = useState<RecipeUsage | null>(null);
  const [usageError, setUsageError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  /** Panel is (going to be) full width. */
  const [expanded, setExpanded] = useState(false);
  /** Full-width layout is showing; it switches on after the panel has finished growing. */
  const [wideLayout, setWideLayout] = useState(false);
  const [doneIngredients, setDoneIngredients] = useState<Set<number>>(new Set());
  const [doneSteps, setDoneSteps] = useState<Set<number>>(new Set());

  // Every time the panel opens it starts as the normal side panel. Done while rendering
  // (not in an effect) so a stale full-width state never flashes on the way in.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setExpanded(false);
      setWideLayout(false);
    }
  }

  // Growing: switch layouts once the width animation is done. Shrinking: switch right away.
  useEffect(() => {
    if (!expanded) {
      setWideLayout(false);
      return;
    }
    const timer = window.setTimeout(() => setWideLayout(true), PANEL_RESIZE_MS);
    return () => window.clearTimeout(timer);
  }, [expanded]);

  // Check marks belong to one meal; clear them when a different meal is shown.
  useEffect(() => {
    setDoneIngredients(new Set());
    setDoneSteps(new Set());
  }, [open, editSlot?.id, viewRecipe?.id]);

  const filteredRecipes = filterRecipes(recipes, searchQuery);
  const hasMatches = filteredRecipes.length > 0;
  const matchedSearch = searchQuery.trim().length > 0;

  /** The library meal this planned day points at (if any). */
  const libRecipe = useMemo(
    () => (editSlot?.recipeId ? recipes.find((r) => r.id === editSlot.recipeId) : undefined),
    [editSlot?.recipeId, recipes]
  );
  const libMap = useMemo(() => libraryIndex(libRecipe?.ingredients), [libRecipe]);
  /** The library meal whose category the picker edits. */
  const categoryRecipe = isViewRecipe ? viewRecipe : libRecipe;
  const originalCategoryId = categoryRecipe?.categoryId ?? "";

  useEffect(() => {
    if (open) {
      setViewMode(true);
      setViewRecipeViewMode(true);
      setSearchQuery("");
      setShowAddForm(false);
      setStaged(new Set());
      setDeleteTarget(null);
      setUsage(null);
      setUsageError(null);
      setCategoryId(
        (editSlot?.recipeId ? recipes.find((r) => r.id === editSlot.recipeId)?.categoryId : viewRecipe?.categoryId) ?? ""
      );
      if (editSlot) {
        setName(editSlot.name);
        setIngredients(
          editSlot.ingredients?.length
            ? editSlot.ingredients.map((i) => ({ ...i }))
            : [{ ...emptyIngredient }]
        );
        setInstructions(editSlot.instructions ?? "");
        setImageUrl(editSlot.imageUrl);
        setSaveToLibrary(false);
        setUpdateLibrary(false);
      } else if (viewRecipe) {
        setName(viewRecipe.name);
        setIngredients(
          viewRecipe.ingredients?.length
            ? viewRecipe.ingredients.map((i) => ({ ...i }))
            : [{ ...emptyIngredient }]
        );
        setInstructions(viewRecipe.instructions ?? "");
        setImageUrl(viewRecipe.imageUrl);
      } else {
        setName("");
        setIngredients([{ ...emptyIngredient }]);
        setInstructions("");
        setImageUrl(undefined);
        setSaveToLibrary(true); // a new meal goes into the library unless unticked
        setUpdateLibrary(false);
      }
    }
  }, [open, editSlot, viewRecipe]);

  const toggleStaged = (key: string) => {
    setStaged((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleDone = (setter: React.Dispatch<React.SetStateAction<Set<number>>>, index: number) =>
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });

  const addIngredient = () => {
    setIngredients((prev) => [...prev, { ...emptyIngredient }]);
  };

  const removeIngredient = (idx: number) => {
    setIngredients((prev) => prev.filter((_, i) => i !== idx));
  };

  const restoreIngredient = (ing: MealIngredient) => {
    setStaged((prev) => {
      const next = new Set(prev);
      next.delete(`ing:${ingredientKey(ing.name)}`);
      return next;
    });
    setIngredients((prev) => [...prev.filter((i) => i.name.trim()), { ...ing }]);
  };

  const updateIngredient = (idx: number, field: keyof MealIngredient, value: string) => {
    if (field === "name") {
      // Renaming a row makes it a different ingredient: drop any pending library update for the old name.
      const oldKey = ingredientKey(ingredients[idx]?.name ?? "");
      if (oldKey && staged.has(`ing:${oldKey}`)) toggleStaged(`ing:${oldKey}`);
    }
    setIngredients((prev) =>
      prev.map((ing, i) => (i === idx ? { ...ing, [field]: value } : ing))
    );
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith("image/")) return;
    const reader = new FileReader();
    reader.onload = () => setImageUrl(reader.result as string);
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleRemovePhoto = () => {
    setImageUrl(undefined);
    fileInputRef.current?.value && (fileInputRef.current.value = "");
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) return;
    const filtered = ingredients.filter((ing) => ing.name.trim());
    const dayDetails: MealDetails = {
      name: trimmedName,
      ingredients: filtered,
      instructions: instructions.trim() || undefined,
    };
    let libraryUpdate: MealDetails | undefined;
    if (isEdit && libRecipe) {
      if (updateLibrary) libraryUpdate = dayDetails;
      else if (staged.size) libraryUpdate = applyToLibrary(libRecipe, dayDetails, staged);
    }
    const payload: SaveMealPayload = {
      name: trimmedName,
      ingredients: filtered,
      saveToLibrary,
      updateLibrary: isEdit && updateLibrary,
      libraryUpdate,
      imageUrl,
      instructions: dayDetails.instructions,
      slotId: editSlot?.id,
      categoryChange:
        categoryRecipe && categoryId !== originalCategoryId
          ? { recipeId: categoryRecipe.id, categoryId }
          : undefined,
      newCategoryId: !categoryRecipe && saveToLibrary && categoryId ? categoryId : undefined,
    };
    if (isViewRecipe && viewRecipe && onUpdateRecipe) {
      onUpdateRecipe(viewRecipe.id, payload);
      return;
    }
    onSave(payload);
  };

  const handleSelectRecipe = (recipe: MealRecipe) => {
    onAssignFromLibrary(recipe);
  };

  const startDelete = (recipe: { id: string; name: string }) => {
    setDeleteTarget(recipe);
    setUsage(null);
    setUsageError(null);
    if (!getRecipeUsage) {
      setUsage({ total: 0, custom: 0 });
      return;
    }
    getRecipeUsage(recipe.id)
      .then(setUsage)
      .catch((err) => setUsageError(err instanceof Error ? err.message : "Could not check where this meal is planned."));
  };

  const title = deleteTarget
    ? "Delete from library"
    : isViewRecipe
      ? viewRecipeViewMode
        ? viewRecipe?.name ?? "Meal"
        : "Edit meal"
      : isEdit
        ? viewMode
          ? editSlot?.name ?? "Meal"
          : "Edit meal"
        : "Add Meal";
  // Which day and meal this dialog is for, e.g. "Wednesday, December 9 · Breakfast".
  const slotContext = slotForModal ?? (editSlot ? { date: editSlot.date, mealType: editSlot.mealType } : null);
  const subtitle =
    slotContext && !deleteTarget
      ? `${format(parseISO(slotContext.date), "EEEE, MMMM d")} · ${mealTypeLabel(slotContext.mealType)}`
      : undefined;
  const showSearchAndResults = !deleteTarget && !isEdit && !isViewRecipe && slotForModal && !showAddForm;
  const showView = !deleteTarget && isEdit && viewMode;
  const showViewRecipe = !deleteTarget && isViewRecipe && viewRecipe && viewRecipeViewMode;
  /** A meal that is not in the library yet, so ticking "Save to meal library" would add it. */
  const addingToLibrary = !isViewRecipe && !(isEdit && editSlot?.recipeId);
  const showForm = !deleteTarget && ((isEdit && !viewMode) || showAddForm || (isViewRecipe && !viewRecipeViewMode));
  // The side panel can grow to full width everywhere except the "pick a meal" search list.
  const canExpand = !!deleteTarget || showView || showViewRecipe || showForm;
  const panelExpanded = canExpand && expanded;
  const isWide = panelExpanded && wideLayout;

  const startEdit = () => {
    if (showView && editSlot) setViewMode(false);
    if (showViewRecipe && viewRecipe) {
      setViewRecipeViewMode(false);
      setName(viewRecipe.name);
      setIngredients(
        viewRecipe.ingredients?.length ? viewRecipe.ingredients.map((i) => ({ ...i })) : [{ ...emptyIngredient }]
      );
      setInstructions(viewRecipe.instructions ?? "");
      setImageUrl(viewRecipe.imageUrl);
    }
  };

  const cancelEdit = () => {
    setStaged(new Set());
    setUpdateLibrary(false);
    if (isEdit) setViewMode(true);
    else if (isViewRecipe) setViewRecipeViewMode(true);
    else setShowAddForm(false);
  };

  // ---- Differences between this day and its library meal (edit form) ----
  const compare = isEdit && !!libRecipe;
  const showLinks = compare && !updateLibrary;
  const formDetails: MealDetails = { name, ingredients, instructions };
  const formDiffers = compare && libRecipe ? detailsDiffer(formDetails, libRecipe) : false;
  const nameDiff = compare && libRecipe ? namesDiffer(name, libRecipe.name) : false;
  const instrDiff = compare && libRecipe ? instructionsDiffer(instructions, libRecipe.instructions) : false;
  const missing = compare && libRecipe ? missingFromDay(ingredients, libRecipe.ingredients) : [];

  /** Highlight only when the difference is not already being sent to the library. */
  const highlighted = (key: string, differs: boolean) => differs && !updateLibrary && !staged.has(key);

  const libraryLinkLine = (key: string, differs: boolean, label: React.ReactNode, actionText = "Update library") => {
    if (!showLinks) return null;
    if (staged.has(key)) {
      return (
        <p className="text-xs text-skydark-text-secondary flex flex-wrap items-center gap-x-1">
          <span>Library will be updated on Save.</span>
          <LinkButton onClick={() => toggleStaged(key)}>Undo</LinkButton>
        </p>
      );
    }
    if (!differs) return null;
    return (
      <p className="text-xs text-amber-900 flex flex-wrap items-center gap-x-1">
        <span>{label}</span>
        <LinkButton onClick={() => toggleStaged(key)}>{actionText}</LinkButton>
      </p>
    );
  };

  // ---- Differences shown in view mode ----
  const viewDiffs = showView && editSlot?.isCustom && libRecipe;
  const viewMissing = viewDiffs ? missingFromDay(editSlot?.ingredients ?? [], libRecipe?.ingredients) : [];
  const viewCategory = categories.find((c) => c.id && c.id === categoryRecipe?.categoryId);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      variant="slideRight"
      onToggleExpand={canExpand ? () => setExpanded((v) => !v) : undefined}
      expanded={panelExpanded}
      rightAction={
        isWide && showForm ? (
          <>
            <button type="button" onClick={cancelEdit} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" form="meal-form" className="btn-primary">
              {isEdit || isViewRecipe ? "Save" : "Add"}
            </button>
          </>
        ) : (showView && editSlot) || (showViewRecipe && viewRecipe) ? (
          <button type="button" onClick={startEdit} className="btn-ghost" aria-label="Edit meal" title="Edit">
            <PencilIcon className="w-5 h-5" />
          </button>
        ) : undefined
      }
    >
      {error && <p role="alert" className="p-3 mb-3 rounded-xl bg-red-50 text-red-700">{error}</p>}
      <div className="flex flex-col h-full">
        {deleteTarget && (
          <div className={`flex flex-col gap-3 ${isWide ? "max-w-xl mx-auto w-full" : ""}`}>
            <p className="text-base font-semibold text-skydark-text">
              Delete “{deleteTarget.name}” from the meal library?
            </p>
            {usageError && (
              <p role="alert" className="p-3 rounded-xl bg-red-50 text-red-700 text-sm">{usageError}</p>
            )}
            {!usage && !usageError && (
              <p className="text-sm text-skydark-text-secondary">Checking where this meal is planned…</p>
            )}
            {usage && (
              <>
                <div className="rounded-xl border border-gray-200 bg-gray-50 p-3 text-sm text-skydark-text">
                  {usage.total === 0 ? (
                    <p>It isn't planned on any days.</p>
                  ) : (
                    <>
                      <p className="font-semibold">
                        Planned {plural(usage.total, "time")}
                        {usage.custom > 0 && (
                          <span className="font-normal text-skydark-text-secondary">
                            {" "}({usage.custom} with custom changes)
                          </span>
                        )}
                      </p>
                      {usage.firstDate && (
                        <p className="text-skydark-text-secondary">
                          {usage.firstDate === usage.lastDate
                            ? `On ${fmtDate(usage.firstDate)}`
                            : `From ${fmtDate(usage.firstDate)} to ${fmtDate(usage.lastDate)}`}
                        </p>
                      )}
                    </>
                  )}
                </div>
                {usage.total > 0 && (
                  <button
                    type="button"
                    onClick={() => onRemoveFromLibrary?.(deleteTarget.id, "keep")}
                    className="btn-primary w-full h-auto py-3 leading-snug whitespace-normal flex-col items-start text-left"
                  >
                    <span>
                      Keep {plural(usage.total, "planned meal")}
                    </span>
                    <span className="text-sm font-normal opacity-90">
                      Copy the name, ingredients and instructions into {usage.total === 1 ? "that day" : `all ${usage.total} days`}, then remove the meal from the library.
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onRemoveFromLibrary?.(deleteTarget.id, "delete")}
                  className="btn-danger w-full h-auto py-3 leading-snug whitespace-normal flex-col items-start text-left"
                >
                  <span>
                    {usage.total > 0
                      ? `Delete everywhere: library meal + ${plural(usage.total, "planned meal")}`
                      : "Delete library meal"}
                  </span>
                  {usage.total > 0 && (
                    <span className="text-sm font-normal opacity-90">
                      Removes it from the library and from {usage.total === 1 ? "the day it's planned on" : `all ${usage.total} days it's planned on`}. This can't be undone.
                    </span>
                  )}
                </button>
              </>
            )}
            <button type="button" onClick={() => setDeleteTarget(null)} className="btn-secondary w-full">
              Cancel
            </button>
          </div>
        )}

        {showViewRecipe && viewRecipe && !isWide && (
          <div className="flex flex-col h-full min-h-0">
            <div className="mb-3 shrink-0">
              <MealPicture
                imageUrl={viewRecipe.imageUrl}
                seed={viewRecipe.id}
                className={`w-full ${viewRecipe.imageUrl ? "h-32" : "h-20"} rounded-xl`}
                iconClassName="w-12 h-12"
              />
            </div>
            <div className="flex-1 min-h-0 overflow-auto">
              <div className="mb-3">
                <p className="text-xs font-medium text-skydark-text-secondary uppercase tracking-wide mb-1.5">
                  Ingredients
                </p>
                <ul className="space-y-0.5 text-sm text-skydark-text">
                  {viewRecipe.ingredients?.length ? (
                    viewRecipe.ingredients.map((ing, i) => (
                      <li key={i} className="flex gap-2">
                        {(ing.quantity || ing.unit) && (
                          <span className="text-skydark-text-secondary shrink-0">
                            {[ing.quantity, ing.unit].filter(Boolean).join(" ")}
                          </span>
                        )}
                        <span>{ing.name}</span>
                      </li>
                    ))
                  ) : (
                    <li className="text-skydark-text-secondary">No ingredients</li>
                  )}
                </ul>
              </div>
              {viewRecipe.instructions?.trim() && (
                <div className="mb-3">
                  <p className="text-xs font-medium text-skydark-text-secondary uppercase tracking-wide mb-1.5">
                    Instructions
                  </p>
                  <p className="text-sm text-skydark-text whitespace-pre-wrap">
                    {viewRecipe.instructions}
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {showView && editSlot && !isWide && (
          <div className="flex flex-col h-full min-h-0">
            {editSlot.recipeId && libRecipe && (
              <p
                className={`mb-3 shrink-0 rounded-xl px-3 py-2 text-sm ${
                  editSlot.isCustom
                    ? "bg-amber-50 border border-amber-200 text-amber-900"
                    : "bg-skydark-accent-bg text-skydark-text"
                }`}
              >
                {editSlot.isCustom
                  ? <>Custom version of library meal “{libRecipe.name}”. Differences are highlighted.</>
                  : <>From the meal library. Library changes show up here automatically.</>}
              </p>
            )}
            <div className="mb-3 shrink-0">
              <MealPicture
                imageUrl={editSlot.imageUrl}
                seed={editSlot.recipeId ?? editSlot.id}
                className={`w-full ${editSlot.imageUrl ? "h-32" : "h-20"} rounded-xl`}
                iconClassName="w-12 h-12"
              />
            </div>
            <div className="flex-1 min-h-0 overflow-auto">
              <div className="mb-3">
                <p className="text-xs font-medium text-skydark-text-secondary uppercase tracking-wide mb-1.5">
                  Ingredients
                </p>
                <ul className="space-y-0.5 text-sm text-skydark-text">
                  {editSlot.ingredients?.length ? (
                    editSlot.ingredients.map((ing, i) => {
                      const d = viewDiffs ? diffIngredient(ing, libMap) : null;
                      const isNew = d?.status === "new";
                      return (
                        <li key={i} className={`flex gap-2 rounded px-1 ${isNew ? DIFF_ROW : ""}`}>
                          {(ing.quantity || ing.unit) && (
                            <span className={`shrink-0 ${d?.status === "changed" ? "text-amber-900 font-semibold bg-amber-50 rounded px-1" : "text-skydark-text-secondary"}`}>
                              {[ing.quantity, ing.unit].filter(Boolean).join(" ")}
                            </span>
                          )}
                          <span>{ing.name}</span>
                          {isNew && <span className="ml-auto text-xs text-amber-900">not in library</span>}
                          {d?.status === "changed" && (
                            <span className="ml-auto text-xs text-amber-900">library: {qtyText(d.library)}</span>
                          )}
                        </li>
                      );
                    })
                  ) : (
                    <li className="text-skydark-text-secondary">No ingredients</li>
                  )}
                  {viewMissing.map((ing, i) => (
                    <li key={`missing-${i}`} className="flex gap-2 px-1 text-skydark-text-secondary">
                      <span className="line-through">
                        {[ing.quantity, ing.unit].filter(Boolean).join(" ")} {ing.name}
                      </span>
                      <span className="ml-auto text-xs text-amber-900">removed for this day</span>
                    </li>
                  ))}
                </ul>
              </div>
              {editSlot.instructions?.trim() && (
                <div className="mb-3">
                  <p className="text-xs font-medium text-skydark-text-secondary uppercase tracking-wide mb-1.5">
                    Instructions
                  </p>
                  <p className="text-sm text-skydark-text whitespace-pre-wrap">
                    {editSlot.instructions}
                  </p>
                </div>
              )}
            </div>
            {onRemove && (
              <button
                type="button"
                onClick={() => {
                  onRemove(editSlot.id);
                }}
                className="mt-3 btn-danger-outline w-full shrink-0"
              >
                Remove from this day
              </button>
            )}
          </div>
        )}

        {isWide && showViewRecipe && viewRecipe && (
          <MealCookView
            name={viewRecipe.name}
            imageUrl={viewRecipe.imageUrl}
            seed={viewRecipe.id}
            category={viewCategory}
            ingredients={viewRecipe.ingredients ?? []}
            instructions={viewRecipe.instructions}
            doneIngredients={doneIngredients}
            doneSteps={doneSteps}
            onToggleIngredient={(i) => toggleDone(setDoneIngredients, i)}
            onToggleStep={(i) => toggleDone(setDoneSteps, i)}
            onClearChecks={() => {
              setDoneIngredients(new Set());
              setDoneSteps(new Set());
            }}
          />
        )}

        {isWide && showView && editSlot && (
          <MealCookView
            name={editSlot.name}
            imageUrl={editSlot.imageUrl}
            seed={editSlot.recipeId ?? editSlot.id}
            category={viewCategory}
            banner={
              editSlot.recipeId && libRecipe ? (
                <p
                  className={`rounded-xl px-3 py-2 text-sm ${
                    editSlot.isCustom
                      ? "bg-amber-50 border border-amber-200 text-amber-900"
                      : "bg-skydark-accent-bg text-skydark-text"
                  }`}
                >
                  {editSlot.isCustom
                    ? <>Custom version of library meal “{libRecipe.name}”. Differences are highlighted.</>
                    : <>From the meal library. Library changes show up here automatically.</>}
                </p>
              ) : undefined
            }
            ingredients={editSlot.ingredients ?? []}
            ingredientNotes={(editSlot.ingredients ?? []).map((ing): IngredientNote => {
              if (!viewDiffs) return null;
              const d = diffIngredient(ing, libMap);
              if (!d) return null;
              if (d.status === "new") return { status: "new", note: "not in library" };
              if (d.status === "changed") return { status: "changed", note: `library: ${qtyText(d.library)}` };
              return { status: "same" };
            })}
            removedIngredients={viewMissing}
            instructions={editSlot.instructions}
            doneIngredients={doneIngredients}
            doneSteps={doneSteps}
            onToggleIngredient={(i) => toggleDone(setDoneIngredients, i)}
            onToggleStep={(i) => toggleDone(setDoneSteps, i)}
            onClearChecks={() => {
              setDoneIngredients(new Set());
              setDoneSteps(new Set());
            }}
            footer={
              onRemove ? (
                <button type="button" onClick={() => onRemove(editSlot.id)} className="btn-danger-outline w-full">
                  Remove from this day
                </button>
              ) : undefined
            }
          />
        )}

        {showSearchAndResults && (
          <>
            <div className="mb-3">
              <label className="block text-sm font-medium text-skydark-text mb-1">
                Search meals
              </label>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="input-skydark"
                placeholder="Search library..."
                autoFocus
                data-autofocus
              />
            </div>
            <button
              type="button"
              onClick={() => setShowAddForm(true)}
              className="w-full shrink-0 mb-3 py-3 rounded-xl border-2 border-dashed border-gray-300 hover:border-skydark-accent hover:bg-skydark-accent-bg text-skydark-accent font-medium transition-colors"
            >
              + New Meal
            </button>
            <div className="flex-1 min-h-0 overflow-auto mb-3" style={{ maxHeight: "70vh" }}>
              <div className="grid grid-cols-2 gap-2">
                {filteredRecipes.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => handleSelectRecipe(r)}
                    className="flex items-center gap-2 p-2 rounded-lg border border-gray-200 hover:border-skydark-accent hover:bg-skydark-accent-bg text-left transition-colors"
                  >
                    <MealPicture
                      imageUrl={r.imageUrl}
                      seed={r.id}
                      className="w-10 h-10 rounded shrink-0"
                      iconClassName="w-6 h-6"
                    />
                    <span className="font-medium text-skydark-text text-sm truncate flex-1 min-w-0">
                      {r.name}
                    </span>
                  </button>
                ))}
              </div>
              {matchedSearch && !hasMatches && (
                <p className="text-sm text-skydark-text-secondary py-2">No matches</p>
              )}
            </div>
          </>
        )}

        {showForm && (
          <form
            id="meal-form"
            onSubmit={handleSubmit}
            className={isWide ? WIDE_GRID : "flex flex-col gap-4 flex-1 min-h-0 overflow-auto -m-1 p-1"}
          >
            {/* Column 1 when fullscreen: name, category, photo, library options, delete.
                In the side panel the wrappers vanish (contents) and everything stacks. */}
            <div className={isWide ? WIDE_COL1 : "contents"}>
            {compare && libRecipe && (
              <p
                className={`rounded-xl px-3 py-2 text-sm ${
                  formDiffers
                    ? "bg-amber-50 border border-amber-200 text-amber-900"
                    : "bg-skydark-accent-bg text-skydark-text"
                }`}
              >
                {formDiffers
                  ? <>This day differs from library meal “{libRecipe.name}” (highlighted). Saving keeps a custom version for this day; use the links or the checkbox below to send changes to the library.</>
                  : <>Linked to library meal “{libRecipe.name}”. Changes you save stay with this day unless you send them to the library.</>}
              </p>
            )}

            <div>
              <label className="block text-sm font-medium text-skydark-text mb-1">
                Meal name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={`input-skydark ${highlighted("name", nameDiff) ? DIFF_FIELD : ""}`}
                placeholder="e.g. Spaghetti Bolognese"
                required
                autoFocus={showAddForm}
              />
              {libRecipe && libraryLinkLine("name", nameDiff, <>Library: “{libRecipe.name}”.</>)}
            </div>
            {categories.length > 0 && (categoryRecipe || (addingToLibrary && saveToLibrary)) && (
              <div>
                <span className="block text-sm font-medium text-skydark-text mb-1">Category</span>
                <div className="flex flex-wrap gap-2">
                  {[...categories, { id: "", name: "None", color: "#9CA3AF" }].map((c) => {
                    const on = categoryId === c.id;
                    return (
                      <button
                        key={c.id || "none"}
                        type="button"
                        onClick={() => setCategoryId(c.id)}
                        className="rounded-full px-3 min-h-[36px] text-sm font-medium border-2"
                        style={on ? { backgroundColor: c.color, borderColor: c.color, color: "white" } : { borderColor: c.color }}
                        aria-pressed={on}
                      >
                        {c.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-skydark-text mb-1">Photo</label>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
              />
              {imageUrl ? (
                <div className={isWide ? "flex flex-col gap-2" : "flex items-start gap-2"}>
                  <img
                    src={imageUrl}
                    alt="Meal"
                    className={isWide ? "w-full h-44 rounded-lg object-cover" : "w-20 h-20 rounded-lg object-cover"}
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="btn-secondary text-sm"
                    >
                      Replace
                    </button>
                    <button
                      type="button"
                      onClick={handleRemovePhoto}
                      className="btn-danger-outline text-sm"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full py-4 rounded-xl border-2 border-dashed border-gray-200 hover:border-skydark-accent hover:bg-skydark-accent-bg text-skydark-text-secondary text-sm"
                >
                  + Add photo
                </button>
              )}
            </div>

            <div className={isWide ? "mt-auto flex flex-col gap-3 pt-3 border-t border-gray-200" : "order-1 flex flex-col gap-4"}>
            {isEdit && editSlot?.recipeId ? (
              <>
                {libRecipe && (
                  <label className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      checked={updateLibrary}
                      onChange={(e) => setUpdateLibrary(e.target.checked)}
                      className="rounded border-gray-300 mt-1"
                    />
                    <span className="text-sm text-skydark-text">
                      Update the library meal with ALL changes (every ingredient, quantity and unit, plus name and instructions)
                      {updateLibrary && formDiffers && (
                        <span className="block text-xs text-skydark-text-secondary">
                          Every highlighted difference will be saved to the library and to all days that use it.
                        </span>
                      )}
                    </span>
                  </label>
                )}
                {onRemoveFromLibrary && libRecipe && (
                  <button
                    type="button"
                    onClick={() => startDelete({ id: libRecipe.id, name: libRecipe.name })}
                    className="btn-danger-outline w-full"
                  >
                    Delete from library
                  </button>
                )}
              </>
            ) : isViewRecipe && viewRecipe ? (
              <>
                {onRemoveFromLibrary && (
                  <button
                    type="button"
                    onClick={() => startDelete({ id: viewRecipe.id, name: viewRecipe.name })}
                    className="btn-danger-outline w-full"
                  >
                    Delete from library
                  </button>
                )}
              </>
            ) : (
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={saveToLibrary}
                  onChange={(e) => setSaveToLibrary(e.target.checked)}
                  className="rounded border-gray-300"
                />
                <span className="text-sm text-skydark-text">Save to meal library</span>
              </label>
            )}
            </div>
            </div>

            <div className={isWide ? WIDE_COL : "contents"}>
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-sm font-medium text-skydark-text">Ingredients</label>
                <button
                  type="button"
                  onClick={addIngredient}
                  className="btn-ghost text-skydark-accent hover:text-skydark-accent min-h-[36px] px-2"
                >
                  + Add ingredient
                </button>
              </div>
              <div className={`space-y-2 ${isWide ? "" : "max-h-72 overflow-auto -mx-1 p-1"}`}>
                {ingredients.map((ing, idx) => {
                  const d = compare ? diffIngredient(ing, libMap) : null;
                  const key = `ing:${ingredientKey(ing.name)}`;
                  const isNew = !!d && d.status === "new" && highlighted(key, true);
                  const qtyHi = !!d && d.qtyDiff && highlighted(key, true);
                  const unitHi = !!d && d.unitDiff && highlighted(key, true);
                  return (
                    <div key={idx} className={`rounded-lg ${isNew ? `${DIFF_ROW} p-1.5` : ""}`}>
                      <div className="flex gap-2 items-center flex-wrap">
                        <input
                          type="text"
                          value={ing.name}
                          onChange={(e) => updateIngredient(idx, "name", e.target.value)}
                          className="flex-1 min-w-[100px] input-skydark py-2"
                          placeholder="Item"
                        />
                        <input
                          type="text"
                          value={ing.quantity}
                          onChange={(e) => updateIngredient(idx, "quantity", e.target.value)}
                          className={`w-20 input-skydark py-2 ${qtyHi ? DIFF_FIELD : ""}`}
                          placeholder="Qty"
                          title={d?.library ? `Library: ${d.library.quantity || "(blank)"}` : undefined}
                        />
                        <input
                          type="text"
                          value={ing.unit}
                          onChange={(e) => updateIngredient(idx, "unit", e.target.value)}
                          className={`w-20 input-skydark py-2 ${unitHi ? DIFF_FIELD : ""}`}
                          placeholder="Unit"
                          title={d?.library ? `Library: ${d.library.unit || "(blank)"}` : undefined}
                        />
                        <button
                          type="button"
                          onClick={() => removeIngredient(idx)}
                          className="btn-icon text-red-500 hover:bg-red-50 hover:text-red-600"
                          aria-label="Remove ingredient"
                        >
                          <CloseIcon className="w-4 h-4" />
                        </button>
                      </div>
                      {d &&
                        libraryLinkLine(
                          key,
                          d.status !== "same",
                          d.status === "new" ? <>Not in the library meal.</> : <>Library: {qtyText(d.library)}.</>,
                          d.status === "new" ? "Add to library" : "Update library"
                        )}
                    </div>
                  );
                })}
                {missing.map((ing) => {
                  const key = `ing:${ingredientKey(ing.name)}`;
                  return (
                    <div
                      key={`missing-${key}`}
                      className={`rounded-lg px-2 py-1.5 text-sm ${highlighted(key, true) ? DIFF_ROW : "bg-gray-50"}`}
                    >
                      <p className="text-skydark-text-secondary">
                        <span className="line-through">
                          {[ing.quantity, ing.unit].filter(Boolean).join(" ")} {ing.name}
                        </span>{" "}
                        <span className="text-xs text-amber-900">— in the library, removed for this day</span>
                      </p>
                      {showLinks && (
                        <p className="text-xs flex flex-wrap items-center gap-x-1">
                          {staged.has(key) ? (
                            <>
                              <span className="text-skydark-text-secondary">Will be removed from the library on Save.</span>
                              <LinkButton onClick={() => toggleStaged(key)}>Undo</LinkButton>
                            </>
                          ) : (
                            <>
                              <LinkButton onClick={() => restoreIngredient(ing)}>Put back</LinkButton>
                              <LinkButton onClick={() => toggleStaged(key)} danger>Remove from library</LinkButton>
                            </>
                          )}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
            </div>

            <div className={isWide ? WIDE_COL : "contents"}>
            <div className={isWide ? "flex flex-col flex-1 min-h-0" : undefined}>
              <label className="block text-sm font-medium text-skydark-text mb-1">
                Instructions
              </label>
              <textarea
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                className={`input-skydark ${
                  isWide ? "flex-1 min-h-[320px] resize-none text-lg leading-relaxed" : "min-h-[80px] resize-y"
                } ${highlighted("instructions", instrDiff) ? DIFF_FIELD : ""}`}
                placeholder={isWide ? "One step per line..." : "Steps or notes..."}
                rows={isWide ? undefined : 3}
              />
              {libraryLinkLine("instructions", instrDiff, <>Different from the library instructions.</>)}
            </div>
            </div>

            {!isWide && (
              <div className="flex gap-2 pt-2 shrink-0 order-2">
                <button type="button" onClick={cancelEdit} className="btn-secondary flex-1">
                  Cancel
                </button>
                <button type="submit" className="btn-primary flex-1">
                  {isEdit || isViewRecipe ? "Save" : "Add"}
                </button>
              </div>
            )}
          </form>
        )}
      </div>
    </Modal>
  );
}
