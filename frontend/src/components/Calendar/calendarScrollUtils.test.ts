import { describe, expect, it } from "vitest";
import { viewForTappedDate, WIDE_SCREEN_QUERY } from "./calendarScrollUtils";

describe("viewForTappedDate", () => {
  it("opens the week on wide screens and the day on narrow ones", () => {
    expect(viewForTappedDate(true)).toBe("week");
    expect(viewForTappedDate(false)).toBe("day");
  });

  it("treats 768px and wider as a wide screen", () => {
    expect(WIDE_SCREEN_QUERY).toBe("(min-width: 768px)");
  });
});
