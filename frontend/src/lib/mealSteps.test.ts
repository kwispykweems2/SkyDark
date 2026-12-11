import { describe, expect, it } from "vitest";
import { parseSteps } from "./mealSteps";

describe("parseSteps", () => {
  it("returns one step per non-empty line", () => {
    expect(parseSteps("Boil water\n\nAdd pasta\r\nDrain")).toEqual(["Boil water", "Add pasta", "Drain"]);
  });
  it("strips leading numbers and bullets but keeps other text intact", () => {
    expect(parseSteps("1. Chop onions\n2) Fry them\n- Add salt\n• Stir\n350 degrees oven\n3.5 cups flour")).toEqual([
      "Chop onions",
      "Fry them",
      "Add salt",
      "Stir",
      "350 degrees oven",
      "3.5 cups flour",
    ]);
  });
  it("handles empty input", () => {
    expect(parseSteps(undefined)).toEqual([]);
    expect(parseSteps("  \n ")).toEqual([]);
  });
});
