import { describe, expect, it } from "vitest";
import { forecastFromHA } from "./useWeeklyWeather";

const p = (datetime: string, is_daytime: boolean, temperature: number, condition = "cloudy") => ({
  datetime,
  is_daytime,
  temperature,
  condition,
});

describe("forecastFromHA twice_daily", () => {
  const now = new Date("2026-12-25T10:00:00");

  it("merges day and night periods into one day", () => {
    const week = forecastFromHA(
      [
        p("2026-12-25T06:00:00", true, 32, "snowy"),
        p("2026-12-25T18:00:00", false, 29),
        p("2026-12-26T06:00:00", true, 42),
      ],
      "twice_daily",
      now
    );
    expect(week).toHaveLength(2);
    expect(week[0]).toMatchObject({ dayLabel: "Today", tempMax: 32, tempMin: 29, condition: "snow" });
    expect(week[1]).toMatchObject({ dayLabel: "Sat", tempMax: 42, tempMin: null });
  });

  it("shows only the low when just tonight is left", () => {
    const week = forecastFromHA([p("2026-12-25T18:00:00", false, 29)], "twice_daily", now);
    expect(week[0]).toMatchObject({ tempMax: null, tempMin: 29 });
  });
});
