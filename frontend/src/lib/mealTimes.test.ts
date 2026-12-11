import { describe, expect, it } from "vitest";
import { isMealTimeHidden, mealTimeLabel, parseMealTimes, resolveMealTimes } from "./mealTimes";

describe("mealTimes", () => {
  it("defaults to the four standard names, all visible", () => {
    expect(resolveMealTimes(undefined)).toEqual([
      { key: "Breakfast", label: "Breakfast", hidden: false },
      { key: "Lunch", label: "Lunch", hidden: false },
      { key: "Dinner", label: "Dinner", hidden: false },
      { key: "Snacks", label: "Snacks", hidden: false },
    ]);
  });

  it("applies renames and hidden flags without changing the stored key or order", () => {
    const out = resolveMealTimes({ Lunch: { label: "Midday" }, Snacks: { hidden: true } });
    expect(out.map((t) => t.key)).toEqual(["Breakfast", "Lunch", "Dinner", "Snacks"]);
    expect(out.find((t) => t.key === "Lunch")?.label).toBe("Midday");
    expect(out.find((t) => t.key === "Snacks")?.hidden).toBe(true);
  });

  it("looks up labels and hidden state by stored meal type, ignoring case, and passes unknown types through", () => {
    const s = { Dinner: { label: "Supper", hidden: true } };
    expect(mealTimeLabel(s, "Dinner")).toBe("Supper");
    expect(mealTimeLabel(s, "dinner")).toBe("Supper");
    expect(mealTimeLabel(s, "Lunch")).toBe("Lunch");
    expect(mealTimeLabel(s, "Brunch")).toBe("Brunch");
    expect(isMealTimeHidden(s, "dinner")).toBe(true);
    expect(isMealTimeHidden(s, "Lunch")).toBe(false);
    expect(isMealTimeHidden(s, "Brunch")).toBe(false);
    expect(isMealTimeHidden(undefined, "Dinner")).toBe(false);
  });

  it("parses server config defensively", () => {
    expect(parseMealTimes(undefined)).toEqual({});
    expect(parseMealTimes("nope")).toEqual({});
    expect(
      parseMealTimes({ Snacks: { label: " Treats ", hidden: true }, Lunch: { label: "", hidden: false }, Brunch: { hidden: true }, Dinner: 5 })
    ).toEqual({ Snacks: { label: "Treats", hidden: true } });
  });
});
