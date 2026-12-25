import { useState, useEffect } from "react";
import { useSkydarkDataContext } from "../contexts/SkydarkDataContext";

export interface WeeklyDay {
  dayLabel: string;
  tempMin: number | null;
  tempMax: number | null;
  precipitation: number | null;
  condition: "sunny" | "cloudy" | "rain" | "snow" | "partly-cloudy";
}

/** Map condition to a short display icon (emoji for no extra deps). */
export function getWeatherIcon(condition: WeeklyDay["condition"], night = false): string {
  if (night && condition === "sunny") return "🌙";
  if (night && condition === "partly-cloudy") return "🌙☁️";
  switch (condition) {
    case "sunny":
      return "☀️";
    case "partly-cloudy":
      return "⛅";
    case "cloudy":
      return "☁️";
    case "rain":
      return "🌧️";
    case "snow":
      return "❄️";
    default:
      return "☀️";
  }
}

/** Map HA condition to our condition type. */
function mapCondition(ha: string | undefined): WeeklyDay["condition"] {
  const c = (ha ?? "").toLowerCase();
  if (c.includes("rain") || c.includes("pouring") || c.includes("lightning") || c.includes("drizzle") || c.includes("thunder")) return "rain";
  if (c.includes("snow") || c.includes("hail")) return "snow";
  if (c.includes("fog") || (c.includes("cloud") && !c.includes("partly"))) return "cloudy";
  if (c.includes("partly") || (c.includes("clear") && c.includes("cloud"))) return "partly-cloudy";
  return "sunny";
}

export interface HAForecast {
  datetime?: string;
  is_daytime?: boolean;
  temperature?: number;
  templow?: number;
  condition?: string;
  precipitation_probability?: number | null;
}

export type ForecastType = "daily" | "twice_daily";

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const num = (v: unknown): number | null => (typeof v === "number" ? Math.round(v) : null);

const dayLabel = (d: Date, now: Date): string =>
  d.toDateString() === now.toDateString() ? "Today" : DAY_NAMES[d.getDay()];

/** Build WeeklyDay[] from a HA forecast. Values HA does not provide stay null. */
export function forecastFromHA(forecast: HAForecast[], type: ForecastType, now = new Date()): WeeklyDay[] {
  if (type === "daily") {
    return forecast.slice(0, 7).map((f, i) => {
      const d = new Date(now);
      d.setDate(d.getDate() + i);
      return {
        dayLabel: dayLabel(d, now),
        tempMin: num(f.templow),
        tempMax: num(f.temperature),
        precipitation: num(f.precipitation_probability),
        condition: mapCondition(f.condition),
      };
    });
  }

  // twice_daily (e.g. NWS): merge the day and night periods of each date.
  const days = new Map<string, WeeklyDay>();
  for (const f of forecast) {
    if (!f.datetime) continue;
    const d = new Date(f.datetime);
    const key = d.toDateString();
    const day: WeeklyDay = days.get(key) ?? {
      dayLabel: dayLabel(d, now),
      tempMin: null,
      tempMax: null,
      precipitation: null,
      condition: mapCondition(f.condition),
    };
    if (f.is_daytime === false) {
      // A later night period (tonight) replaces an early-morning "overnight" one.
      day.tempMin = num(f.temperature);
    } else {
      day.tempMax = num(f.temperature);
      day.condition = mapCondition(f.condition);
    }
    const chance = num(f.precipitation_probability);
    if (chance !== null) day.precipitation = Math.max(day.precipitation ?? 0, chance);
    days.set(key, day);
  }
  return [...days.values()].slice(0, 7);
}

/** True while Home Assistant reports the sun below the horizon. */
export function useIsNight(): boolean {
  const conn = useSkydarkDataContext()?.data?.connection;
  const [night, setNight] = useState(false);

  useEffect(() => {
    if (!conn || typeof conn.subscribeMessage !== "function") return;
    let disposed = false;
    let unsub: (() => void) | undefined;
    conn
      .subscribeMessage<{ result?: unknown }>(
        (msg) => setNight(String(msg.result).toLowerCase() === "true"),
        { type: "render_template", template: "{{ is_state('sun.sun', 'below_horizon') }}" }
      )
      .then((u) => {
        if (disposed) void u();
        else unsub = u;
      })
      .catch(() => setNight(false));
    return () => {
      disposed = true;
      unsub?.();
    };
  }, [conn]);

  return night;
}

/** Forecast for the configured weather entity; empty when there is none. */
export function useWeeklyWeather(): WeeklyDay[] {
  const skydark = useSkydarkDataContext();
  const [week, setWeek] = useState<WeeklyDay[]>([]);

  useEffect(() => {
    setWeek([]);
    const conn = skydark?.data?.connection;
    const entityId = skydark?.data?.config?.weather_entity;
    if (!conn || !entityId || typeof entityId !== "string" || typeof conn.subscribeMessage !== "function") return;

    let disposed = false;
    let unsub: (() => void) | undefined;
    let lastKey = "";
    const subscribe = (type: ForecastType) =>
      conn.subscribeMessage<{ forecast?: HAForecast[] | null }>(
        (msg) => {
          const parsed = forecastFromHA(Array.isArray(msg.forecast) ? msg.forecast : [], type);
          const key = JSON.stringify(parsed);
          if (key === lastKey) return;
          lastKey = key;
          setWeek(parsed);
        },
        { type: "weather/subscribe_forecast", forecast_type: type, entity_id: entityId }
      );

    // Not every integration offers "daily"; HA rejects it, so fall back (NWS is twice_daily).
    subscribe("daily")
      .catch(() => subscribe("twice_daily"))
      .then((u) => {
        if (disposed) void u();
        else unsub = u;
      })
      .catch((err) => console.warn("SkyDark: no forecast for", entityId, err));
    return () => {
      disposed = true;
      unsub?.();
    };
  }, [skydark?.data?.connection, skydark?.data?.config?.weather_entity]);

  return week;
}
