/**
 * What the Meals view sends to the server when a meal is saved from the dialog.
 * Kept separate from the view so the rules (when a meal goes into the library, and in
 * which category) can be tested.
 */

export interface MealSaveFields {
  name: string;
  ingredients: { name: string; quantity?: string; unit?: string }[];
  instructions?: string;
  saveToLibrary: boolean;
  /** Category chosen for a meal that is being added to the library (not for one already in it). */
  newCategoryId?: string;
}

const normIngredients = (ingredients: MealSaveFields["ingredients"]) =>
  ingredients.map((i) => ({ name: i.name, quantity: i.quantity ?? "", unit: i.unit ?? "" }));

/** Saving a meal already planned on a day. `recipeId` is its library meal, if it has one. */
export function updateMealArgs(slotId: string, data: MealSaveFields, recipeId?: string) {
  return {
    meal_id: slotId,
    name: data.name,
    ingredients: normIngredients(data.ingredients),
    instructions: data.instructions ?? "",
    // A one-off meal that is saved to the library becomes a new library meal and the day links to it.
    ...(data.saveToLibrary && !recipeId
      ? { save_to_library: true, ...(data.newCategoryId ? { category_id: data.newCategoryId } : {}) }
      : {}),
  };
}

/** Saving a brand new meal into a day. */
export function addMealArgs(slot: { date: string; mealType: string }, data: MealSaveFields) {
  return {
    name: data.name,
    meal_date: slot.date,
    meal_type: slot.mealType,
    ingredients: normIngredients(data.ingredients),
    instructions: data.instructions,
    save_to_library: data.saveToLibrary,
    ...(data.saveToLibrary && data.newCategoryId ? { category_id: data.newCategoryId } : {}),
  };
}
