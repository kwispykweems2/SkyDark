import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import MealModal from "./MealModal";
import type { MealRecipe, MealSlot } from "../../types/meals";

afterEach(cleanup);

const recipe: MealRecipe = {
  id: "r1",
  name: "Tacos",
  categoryId: "dinner",
  ingredients: [
    { name: "Tortillas", quantity: "8", unit: "" },
    { name: "Beef", quantity: "1", unit: "lb" },
  ],
  instructions: "1. Brown the beef\n2. Warm the tortillas\nServe",
};

const slot: MealSlot = {
  id: "s1",
  date: "2026-12-09",
  mealType: "Dinner",
  name: "Tacos",
  recipeId: "r1",
  ingredients: recipe.ingredients,
  instructions: recipe.instructions,
};

const categories = [{ id: "dinner", name: "Dinner", color: "#336699" }];

function renderModal(props: Partial<React.ComponentProps<typeof MealModal>> = {}) {
  const onClose = vi.fn();
  const onSave = vi.fn();
  render(
    <MealModal
      open
      onClose={onClose}
      slotForModal={null}
      editSlot={slot}
      viewRecipe={null}
      recipes={[recipe]}
      categories={categories}
      onSave={onSave}
      onAssignFromLibrary={vi.fn()}
      onRemoveFromLibrary={vi.fn()}
      {...props}
    />
  );
  return { onClose, onSave };
}

const expand = async () => {
  fireEvent.click(screen.getByRole("button", { name: "Expand panel" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Collapse panel" })).toBeTruthy());
  // The full-width layout (its "Ingredients" heading) appears once the panel has finished growing.
  await screen.findByRole("heading", { name: "Ingredients" });
};

describe("MealModal saving to the library", () => {
  const twoCategories = [
    { id: "dinner", name: "Dinner", color: "#336699" },
    { id: "soup", name: "Soup", color: "#118844" },
  ];
  const addProps = { editSlot: null, slotForModal: { date: "2026-12-09", mealType: "Dinner" }, categories: twoCategories };
  const saveBox = () => screen.getByRole("checkbox", { name: "Save to meal library" }) as HTMLInputElement;

  it("Add Meal saves to the library by default and lets you pick a category", async () => {
    const { onSave } = renderModal(addProps);
    fireEvent.click(screen.getByRole("button", { name: "+ New Meal" }));
    expect(saveBox().checked).toBe(true);
    fireEvent.change(screen.getByPlaceholderText("e.g. Spaghetti Bolognese"), { target: { value: "Minestrone" } });
    fireEvent.click(screen.getByRole("button", { name: "Soup" }));
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(onSave).toHaveBeenCalledOnce();
    expect(onSave.mock.calls[0][0]).toMatchObject({ name: "Minestrone", saveToLibrary: true, newCategoryId: "soup" });
  });

  it("Add Meal: unticking the box removes the category choice and keeps the meal out of the library", () => {
    const { onSave } = renderModal(addProps);
    fireEvent.click(screen.getByRole("button", { name: "+ New Meal" }));
    fireEvent.click(screen.getByRole("button", { name: "Soup" }));
    fireEvent.click(saveBox());
    expect(screen.queryByRole("button", { name: "Soup" })).toBeNull();
    fireEvent.change(screen.getByPlaceholderText("e.g. Spaghetti Bolognese"), { target: { value: "Leftovers" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    const payload = onSave.mock.calls[0][0];
    expect(payload.saveToLibrary).toBe(false);
    expect(payload.newCategoryId).toBeUndefined();
  });

  it("Add Meal starts with the box ticked again each time it opens", () => {
    renderModal(addProps);
    fireEvent.click(screen.getByRole("button", { name: "+ New Meal" }));
    fireEvent.click(saveBox());
    expect(saveBox().checked).toBe(false);
    cleanup();
    renderModal(addProps);
    fireEvent.click(screen.getByRole("button", { name: "+ New Meal" }));
    expect(saveBox().checked).toBe(true);
  });

  it("editing a meal that is not in the library can add it to the library, with a category", () => {
    const oneOff: MealSlot = { id: "s2", date: "2026-12-09", mealType: "Lunch", name: "Leftover chili", ingredients: [{ name: "Beans", quantity: "1", unit: "can" }] };
    const { onSave } = renderModal({ editSlot: oneOff, categories: twoCategories });
    fireEvent.click(screen.getByRole("button", { name: "Edit meal" }));
    expect(saveBox().checked).toBe(false); // off by default when editing
    expect(screen.queryByRole("button", { name: "Soup" })).toBeNull();
    fireEvent.click(saveBox());
    fireEvent.click(screen.getByRole("button", { name: "Soup" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave).toHaveBeenCalledOnce();
    expect(onSave.mock.calls[0][0]).toMatchObject({ slotId: "s2", saveToLibrary: true, newCategoryId: "soup" });
  });

  it("a meal already in the library keeps its category picker and has no 'save to library' box", () => {
    renderModal({ categories: twoCategories });
    fireEvent.click(screen.getByRole("button", { name: "Edit meal" }));
    expect(screen.getByRole("button", { name: "Soup" })).toBeTruthy();
    expect(screen.queryByRole("checkbox", { name: "Save to meal library" })).toBeNull();
  });
});

describe("MealModal meal-time names", () => {
  it("shows the renamed meal time in the subtitle", () => {
    renderModal({
      editSlot: null,
      slotForModal: { date: "2026-12-09", mealType: "Dinner" },
      mealTypeLabel: (t) => (t === "Dinner" ? "Supper" : t),
    });
    expect(screen.getByText(/Wednesday, December 9 · Supper/)).toBeTruthy();
  });
});

describe("MealModal fullscreen", () => {
  it("toggles between side panel and fullscreen, and keeps a separate close button", async () => {
    const { onClose } = renderModal();
    expect(screen.queryByRole("button", { name: "Close" })).toBeTruthy();
    await expand();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Collapse panel" }));
    expect(screen.getByRole("button", { name: "Expand panel" })).toBeTruthy();
  });

  it("lets you tap ingredients and steps to check them off in the fullscreen view", async () => {
    renderModal();
    await expand();
    const beef = await screen.findByRole("button", { name: /Beef/ });
    expect(beef.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(beef);
    expect(beef.getAttribute("aria-pressed")).toBe("true");
    // Steps are numbered by the view, so the typed "1." is not shown twice.
    const step = screen.getByRole("button", { name: /Brown the beef/ });
    expect(step.textContent).toBe("1Brown the beef");
    fireEvent.click(step);
    expect(step.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Clear checks" }));
    expect(beef.getAttribute("aria-pressed")).toBe("false");
  });

  it("moves Save and Cancel to the top bar when editing fullscreen, and keeps unsaved edits across resizing", async () => {
    const { onSave } = renderModal();
    await expand();
    fireEvent.click(screen.getByRole("button", { name: "Edit meal" }));
    const save = await screen.findByRole("button", { name: "Save" });
    expect(save.getAttribute("form")).toBe("meal-form");
    expect(screen.getByRole("button", { name: "Cancel" })).toBeTruthy();

    const name = screen.getByDisplayValue("Tacos");
    fireEvent.change(name, { target: { value: "Fish tacos" } });

    // Back to the side panel: same form, same edits, Save/Cancel now at the bottom of the form.
    fireEvent.click(screen.getByRole("button", { name: "Collapse panel" }));
    const form = document.getElementById("meal-form") as HTMLFormElement;
    expect((within(form).getByPlaceholderText("e.g. Spaghetti Bolognese") as HTMLInputElement).value).toBe("Fish tacos");
    fireEvent.click(within(form).getByRole("button", { name: "Save" }));
    expect(onSave).toHaveBeenCalledOnce();
    expect(onSave.mock.calls[0][0].name).toBe("Fish tacos");
  });

  it("offers Delete from library in the edit form and does not offer resizing on the meal search list", async () => {
    renderModal();
    fireEvent.click(screen.getByRole("button", { name: "Edit meal" }));
    expect(await screen.findByRole("button", { name: "Delete from library" })).toBeTruthy();
    cleanup();
    renderModal({ editSlot: null, slotForModal: { date: "2026-12-09", mealType: "Dinner" } });
    expect(screen.queryByRole("button", { name: "Expand panel" })).toBeNull();
    expect(screen.getByRole("button", { name: "Close" })).toBeTruthy();
  });
});
