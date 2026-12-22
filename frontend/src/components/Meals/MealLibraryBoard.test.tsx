import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import MealLibraryBoard from "./MealLibraryBoard";
import type { MealRecipe } from "../../types/meals";

afterEach(cleanup);

const recipes: MealRecipe[] = [
  {
    id: "r1",
    name: "Spaghetti",
    categoryId: "dinner",
    ingredients: [
      { name: "Pasta", quantity: "1", unit: "lb" },
      { name: "Sauce", quantity: "1", unit: "jar" },
    ],
    instructions: "1. Boil the water\n2. Add the pasta",
  },
  { id: "r2", name: "Toast", categoryId: "dinner", ingredients: [{ name: "Bread", quantity: "2", unit: "" }] },
  { id: "r3", name: "Salad", categoryId: "dinner", ingredients: [], instructions: "\n  \nChop the lettuce\nToss" },
];

function renderBoard() {
  render(
    <MealLibraryBoard
      categories={[{ id: "dinner", name: "Dinner", color: "#336699" }]}
      recipes={recipes}
      dragPropsFor={() => ({ style: {}, draggable: false, onTouchStart: vi.fn(), onMouseDown: vi.fn() }) as never}
      onSelect={vi.fn()}
      onOpen={vi.fn()}
    />
  );
}

describe("MealLibraryBoard cards", () => {
  it("shows the first line of the instructions under the title, not the ingredient count", () => {
    renderBoard();
    expect(screen.getAllByText("Boil the water").length).toBeGreaterThan(0); // typed "1." is not shown
    expect(screen.getAllByText("Chop the lettuce").length).toBeGreaterThan(0); // blank lines skipped
    expect(screen.queryByText(/\d+ ingredients?/)).toBeNull();
    expect(screen.queryByText("No ingredients yet")).toBeNull();
    expect(screen.queryByText("Add the pasta")).toBeNull(); // only the first line
  });

  it("says so when a meal has no instructions yet", () => {
    renderBoard();
    expect(screen.getAllByText("No instructions yet").length).toBeGreaterThan(0);
  });
});
