/**
 * Single shared hook: HA WebSocket connection + all SkyDark domain data
 * with loading/error state and retry. Used by views and AppContext to sync from backend.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { getHAConnection } from "../lib/haConnection";
import { parseMealTimes, type MealTimeSettings } from "../lib/mealTimes";
import type { Connection } from "home-assistant-js-websocket";
import {
  fetchConfig,
  fetchEvents,
  fetchFamilyMembers,
  fetchLists,
  fetchMeals,
  fetchTasks,
  fetchPoints,
  fetchRewards,
  fetchMealRecipes,
  type SkydarkMealCategory,
  eventToCalendarEvent,
  type SkydarkEvent,
  type SkydarkList,
  type SkydarkListItem,
  type SkydarkMeal,
  type SkydarkMealRecipe,
  type SkydarkTask,
  type SkydarkReward,
} from "../lib/skyDarkApi";
import { defaultLoadRange } from "../lib/dates";
import type { CalendarEvent } from "../types/calendar";
import type { FamilyMember } from "../types/calendar";

export interface SkydarkDataState {
  connection: Connection | null;
  events: CalendarEvent[];
  tasks: SkydarkTask[];
  lists: SkydarkList[];
  listItems: Record<string, SkydarkListItem[]>;
  meals: SkydarkMeal[];
  recipes: SkydarkMealRecipe[];
  mealCategories: SkydarkMealCategory[];
  familyMembers: FamilyMember[];
  config: {
    family_name?: string;
    weather_entity?: string;
    panel_url?: string;
    version?: string | null;
    /** Hidden/renamed meal times (shared on the server). */
    meal_times?: MealTimeSettings;
  } | null;
  pointsByMember: Record<string, number>;
  rewards: SkydarkReward[];
  loading: boolean;
  error: string | null;
}

const initialState: SkydarkDataState = {
  connection: null,
  events: [],
  tasks: [],
  lists: [],
  listItems: {},
  meals: [],
  recipes: [],
  mealCategories: [],
  familyMembers: [],
  config: null,
  pointsByMember: {},
  rewards: [],
  loading: true,
  error: null,
};

/** Keep the previous reference when the new value is deeply equal, so unchanged data doesn't re-render consumers. */
function same<T>(prev: T, next: T): T {
  if (prev === next) return prev;
  try {
    return JSON.stringify(prev) === JSON.stringify(next) ? prev : next;
  } catch {
    return next;
  }
}

/** Shallow merge that returns `prev` itself when nothing actually changed. */
function merge(prev: SkydarkDataState, patch: Partial<SkydarkDataState>): SkydarkDataState {
  for (const k of Object.keys(patch) as (keyof SkydarkDataState)[]) {
    if (prev[k] !== patch[k]) return { ...prev, ...patch };
  }
  return prev;
}

export function useSkydarkData(): {
  data: SkydarkDataState;
  refetch: () => Promise<void>;
  refetchEvents: (startDate?: string, endDate?: string) => Promise<void>;
  refetchMeals: (startDate?: string, endDate?: string) => Promise<void>;
} {
  const [data, setData] = useState<SkydarkDataState>(initialState);
  const eventRange = useRef(defaultLoadRange());
  const mealRange = useRef(defaultLoadRange());
  const eventRequest = useRef(0);
  const mealRequest = useRef(0);

  const load = useCallback(
    async (conn: Connection, startDate?: string, endDate?: string) => {
      const range = eventRange.current;
      const start = startDate ?? range.start;
      const end = endDate ?? range.end;
      const eventVersion = ++eventRequest.current;
      const mealVersion = ++mealRequest.current;
      const [eventsRes, tasksRes, listsRes, mealsRes, familyRes, configRes, pointsRes, rewardsRes, recipesRes] =
        await Promise.all([
          fetchEvents(conn, start, end),
          fetchTasks(conn),
          fetchLists(conn),
          fetchMeals(conn, mealRange.current.start.slice(0,10), mealRange.current.end.slice(0,10)),
          fetchFamilyMembers(conn),
          fetchConfig(conn),
          fetchPoints(conn),
          fetchRewards(conn),
          fetchMealRecipes(conn).catch(() => ({ recipes: [] as SkydarkMealRecipe[], categories: [] as SkydarkMealCategory[] })),
        ]);

      const events: CalendarEvent[] = (eventsRes.events ?? []).map((e: SkydarkEvent) => eventToCalendarEvent(e));
      const listItems: Record<string, SkydarkListItem[]> = listsRes.list_items ?? {};
      const cfg = configRes.config ?? {};
      const config = {
        panel_url: configRes.panel_url,
        family_name: (cfg as { family_name?: string }).family_name,
        weather_entity: (cfg as { weather_entity?: string }).weather_entity,
        meal_times: parseMealTimes((cfg as { meal_times?: unknown }).meal_times),
        version: configRes.version ?? null,
      };

      setData((prev) => merge(prev, {
        connection: conn,
        events: eventVersion === eventRequest.current ? same(prev.events, events) : prev.events,
        tasks: same(prev.tasks, tasksRes.tasks ?? []),
        lists: same(prev.lists, listsRes.lists ?? []),
        listItems: same(prev.listItems, listItems),
        meals: mealVersion === mealRequest.current ? same(prev.meals, mealsRes.meals ?? []) : prev.meals,
        recipes: same(prev.recipes, recipesRes.recipes ?? []),
        mealCategories: same(prev.mealCategories, recipesRes.categories ?? []),
        familyMembers: same(prev.familyMembers, Array.isArray(familyRes.family_members) ? familyRes.family_members : []),
        config: same(prev.config, config),
        pointsByMember: same(prev.pointsByMember, pointsRes.points_by_member ?? {}),
        rewards: same(prev.rewards, rewardsRes.rewards ?? []),
        loading: false,
        error: null,
      }));
    },
    []
  );

  const refetch = useCallback(async () => {
    setData((prev) => merge(prev, { loading: !prev.connection, error: null }));
    try {
      const conn = await getHAConnection();
      await load(conn);
    } catch (e) {
      const message = e instanceof Error ? e.message : "Failed to load data";
      setData((prev) => ({
        ...prev,
        loading: false,
        error: message,
      }));
    }
  }, [load]);

  const refetchEvents = useCallback(
    async (startDate?: string, endDate?: string) => {
      const conn = data.connection;
      if (!conn) return;
      try {
        const range = eventRange.current;
        const start = startDate ?? range.start;
        const end = endDate ?? range.end;
        eventRange.current = { start, end };
        const request = ++eventRequest.current;
        const res = await fetchEvents(conn, start, end);
        const events = (res.events ?? []).map((e: SkydarkEvent) => eventToCalendarEvent(e));
        if (request === eventRequest.current) setData((prev) => { const next = same(prev.events, events); return next === prev.events ? prev : { ...prev, events: next }; });
      } catch {
        // keep previous events on partial failure
      }
    },
    [data.connection]
  );

  const refetchMeals = useCallback(
    async (startDate?: string, endDate?: string) => {
      const conn = data.connection;
      if (!conn) return;
      try {
        const range = mealRange.current;
        const start = startDate ?? range.start;
        const end = endDate ?? range.end;
        mealRange.current = { start, end };
        const request = ++mealRequest.current;
        const res = await fetchMeals(conn, start.slice(0,10), end.slice(0,10));
        if (request === mealRequest.current) setData((prev) => { const next = same(prev.meals, res.meals ?? []); return next === prev.meals ? prev : { ...prev, meals: next }; });
      } catch {
        // keep previous meals
      }
    },
    [data.connection]
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setData((prev) => merge(prev, { loading: !prev.connection, error: null }));
      try {
        const conn = await getHAConnection();
        if (cancelled) return;
        await load(conn);
      } catch (e) {
        if (cancelled) return;
        const message = e instanceof Error ? e.message : "Failed to connect";
        setData((prev) => ({
          ...prev,
          loading: false,
          error: message,
        }));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [load]);

  useEffect(() => {
    const conn = data.connection;
    if (!conn) return;
    let disposed = false;
    let unsubscribe: (() => void) | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      if (disposed || document.hidden) return;
      clearTimeout(timer);
      timer = setTimeout(() => void refetch(), 150);
    };
    let pollMs = 60_000;
    let interval: ReturnType<typeof setInterval> | undefined;
    const startPolling = () => { clearInterval(interval); interval = setInterval(refresh, pollMs); };
    if (typeof conn.subscribeEvents === "function") {
      conn.subscribeEvents(refresh, "skydark_calendar_updated").then(unsub => {
        if (disposed) { unsub(); return; }
        unsubscribe = unsub;
        // Updates are pushed, so the poll is only a safety net.
        pollMs = 5 * 60_000;
        startPolling();
      }).catch(() => { /* the 60s poll below provides a fallback */ });
    }
    conn.addEventListener("ready", refresh);
    document.addEventListener("visibilitychange", refresh);
    startPolling();
    return () => {
      disposed = true; clearTimeout(timer); clearInterval(interval); unsubscribe?.();
      conn.removeEventListener("ready", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [data.connection, refetch]);

  return { data, refetch, refetchEvents, refetchMeals };
}
