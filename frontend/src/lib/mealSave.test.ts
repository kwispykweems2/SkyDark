import { describe, expect, it } from "vitest";
import { addMealArgs, updateMealArgs } from "./mealSave";

const base = {
  name: "Soup",
  ingredients: [{ name: "Broth" }, { name: "Carrots", quantity: "2", unit: "" }],
  instructions: "Simmer",
  saveToLibrary: false,
};

describe("updateMealArgs", () => {
  it("is a plain update when the meal is not being added to the library", () => {
    expect(updateMealArgs("s1", base)).toEqual({
      meal_id: "s1",
      name: "Soup",
      ingredients: [
        { name: "Broth", quantity: "", unit: "" },
        { name: "Carrots", quantity: "2", unit: "" },
      ],
      instructions: "Simmer",
    });
  });

  it("asks the server to add a one-off meal to the library, in the chosen category", () => {
    const args = updateMealArgs("s1", { ...base, saveToLibrary: true, newCategoryId: "c1" });
    expect(args).toMatchObject({ save_to_library: true, category_id: "c1" });
  });

  it("does not send a category when none was chosen", () => {
    const args = updateMealArgs("s1", { ...base, saveToLibrary: true });
    expect(args.save_to_library).toBe(true);
    expect("category_id" in args).toBe(false);
  });

  it("never creates a second library meal for a meal that already has one", () => {
    const args = updateMealArgs("s1", { ...base, saveToLibrary: true, newCategoryId: "c1" }, "recipe-9");
    expect("save_to_library" in args).toBe(false);
    expect("category_id" in args).toBe(false);
  });
});

describe("addMealArgs", () => {
  const slot = { date: "2026-12-09", mealType: "Dinner" };

  it("sends the category only when saving to the library", () => {
    expect(addMealArgs(slot, { ...base, saveToLibrary: true, newCategoryId: "c1" })).toMatchObject({
      meal_date: "2026-12-09",
      meal_type: "Dinner",
      save_to_library: true,
      category_id: "c1",
    });
    const oneOff = addMealArgs(slot, { ...base, saveToLibrary: false, newCategoryId: "c1" });
    expect(oneOff.save_to_library).toBe(false);
    expect("category_id" in oneOff).toBe(false);
  });
});
