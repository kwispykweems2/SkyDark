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
