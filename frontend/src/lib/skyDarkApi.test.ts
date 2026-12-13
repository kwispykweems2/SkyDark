import { beforeEach, describe, expect, it, vi } from "vitest";

const callService = vi.fn().mockResolvedValue(undefined);
vi.mock("home-assistant-js-websocket", () => ({ callService: (...args: unknown[]) => callService(...args) }));

import {
  eventToCalendarEvent,
  parseAssigneeIds,
  serviceAddEvent,
  serviceUpdateEvent,
  type SkydarkEvent,
} from "./skyDarkApi";

const conn = {} as never;
const base: SkydarkEvent = { id: "e1", title: "Dinner", start_time: "2026-12-14T18:00:00" };
const sent = () => callService.mock.calls[0][3] as Record<string, unknown>;

beforeEach(() => callService.mockClear());

describe("reading assignees", () => {
  it("parses arrays, JSON lists and comma-separated strings", () => {
    expect(parseAssigneeIds(["a", "b"])).toEqual(["a", "b"]);
    expect(parseAssigneeIds('["a","b","c"]')).toEqual(["a", "b", "c"]);
    expect(parseAssigneeIds("a, b")).toEqual(["a", "b"]);
    expect(parseAssigneeIds("")).toEqual([]);
    expect(parseAssigneeIds(null)).toEqual([]);
  });

  it("shows every assignee of an event", () => {
    const event = eventToCalendarEvent({ ...base, calendar_id: "a", calendar_ids: '["a","b","c"]' });
    expect(event.calendar_id).toEqual(["a", "b", "c"]);
  });

  it("falls back to the single assignee, and to none", () => {
    expect(eventToCalendarEvent({ ...base, calendar_id: "a", calendar_ids: null }).calendar_id).toEqual(["a"]);
    expect(eventToCalendarEvent(base).calendar_id).toBeUndefined();
  });
});

describe("saving assignees", () => {
  it("sends the whole list for several assignees, with the first as calendar_id", async () => {
    await serviceAddEvent(conn, { title: "Dinner", start_time: "x", calendar_id: ["a", "b", "c"] });
    expect(sent().calendar_id).toBe("a");
    expect(sent().calendar_ids).toEqual(["a", "b", "c"]);
  });

  it("sends only calendar_id for one assignee, so an older backend still works", async () => {
    await serviceAddEvent(conn, { title: "Dinner", start_time: "x", calendar_id: ["a"] });
    expect(sent().calendar_id).toBe("a");
    expect("calendar_ids" in sent()).toBe(false);
  });

  it("clears the assignees on update when none are left", async () => {
    await serviceUpdateEvent(conn, { event_id: "e1", calendar_id: undefined });
    expect(sent().calendar_ids).toEqual([]);
  });

  it("does not clear them when adding without any", async () => {
    await serviceAddEvent(conn, { title: "Dinner", start_time: "x", calendar_id: undefined });
    expect("calendar_ids" in sent()).toBe(false);
  });

  it("leaves the assignees alone when an event is only moved", async () => {
    await serviceUpdateEvent(conn, { event_id: "e1", start_time: "x", end_time: "y" });
    expect("calendar_id" in sent()).toBe(false);
    expect("calendar_ids" in sent()).toBe(false);
  });
});
