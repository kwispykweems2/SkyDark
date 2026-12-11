export interface MealIngredient {
  name: string;
  quantity: string;
  unit: string;
}

export interface MealCategory {
  id: string;
  name: string;
  color?: string;
}

export interface MealRecipe {
  id: string;
  name: string;
  /** Library category id (one per meal); undefined = uncategorised ("Other"). */
  categoryId?: string;
  ingredients: MealIngredient[];
  imageUrl?: string;
  instructions?: string;
}

export interface MealSlot {
  id: string;
  date: string;
  mealType: string;
  name: string;
  recipeId?: string;
  /** True when this day is a custom version of its library meal (recipeId). */
  isCustom?: boolean;
  ingredients?: MealIngredient[];
  imageUrl?: string;
  instructions?: string;
}
