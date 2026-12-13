import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
vi.mock("../../contexts/AppContext", () => ({ useAppContext: () => ({ addFamilyMember: vi.fn() }) }));
vi.mock("../../contexts/SkydarkDataContext", () => ({ useSkydarkDataContext: () => null }));
import EventModal from "./EventModal";
import type { CalendarEvent } from "../../types/calendar";
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/** Opens a time field's dialog and picks hour, minute and AM/PM, then Done. */
function pickTime(dialogName: string, hour: number, minute: string, half: "AM" | "PM") {
  fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${dialogName}:`) }));
  const dialog = screen.getByRole("dialog", { name: dialogName });
  fireEvent.click(within(dialog).getByRole("button", { name: `Hour ${hour}` }));
  fireEvent.click(within(dialog).getByRole("button", { name: `Minute ${minute}` }));
  fireEvent.click(within(dialog).getByRole("button", { name: half }));
  fireEvent.click(within(dialog).getByRole("button", { name: "Done" }));
}

const noon = new Date(2026, 10, 1, 12, 0);

describe("Event form", () => {
  it("preserves the form until the caller confirms a save", () => {
    const save = vi.fn(), close = vi.fn();
    render(<EventModal open onClose={close} onSave={save} familyMembers={[]} error="Could not save" />);
    fireEvent.change(screen.getByRole("textbox", { name: "Event title" }), { target: { value: "Dentist" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(save).toHaveBeenCalledOnce();
    expect(close).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain("Could not save");
  });

  it("rejects an end before the start", () => {
    const save = vi.fn();
    render(<EventModal open onClose={() => {}} onSave={save} familyMembers={[]} initialStart={noon} />);
    fireEvent.change(screen.getByRole("textbox", { name: "Event title" }), { target: { value: "Dentist" } });
    pickTime("End time", 11, "00", "AM");
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(save).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain("end time after");
  });

  it("starts a new event on the next 15-minute mark and lasts one hour", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 13, 18, 7, 30));
    render(<EventModal open onClose={() => {}} onSave={() => {}} familyMembers={[]} />);
    expect(screen.getByRole("button", { name: "Start time: 6:15 PM" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "End time: 7:15 PM" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Start date: Sun, Dec 13, 2026" })).toBeTruthy();
  });

  it("moves the end with the start so the duration is kept", () => {
    render(<EventModal open onClose={() => {}} onSave={() => {}} familyMembers={[]} initialStart={noon} />);
    pickTime("Start time", 3, "30", "PM");
    expect(screen.getByRole("button", { name: "Start time: 3:30 PM" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "End time: 4:30 PM" })).toBeTruthy();
  });

  it("lets the time be changed, not just the date", () => {
    const save = vi.fn();
    render(<EventModal open onClose={() => {}} onSave={save} familyMembers={[]} initialStart={noon} />);
    fireEvent.change(screen.getByRole("textbox", { name: "Event title" }), { target: { value: "Dentist" } });
    pickTime("Start time", 9, "45", "AM");
    pickTime("End time", 10, "15", "AM");
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    const saved = save.mock.calls[0][0];
    expect(new Date(saved.start_time).getHours()).toBe(9);
    expect(new Date(saved.start_time).getMinutes()).toBe(45);
    expect(new Date(saved.end_time).getHours()).toBe(10);
    expect(new Date(saved.end_time).getMinutes()).toBe(15);
  });

  describe("highlighting the time on the calendar", () => {
    const hours = (r: { start: Date; end: Date } | null) => r && [r.start.getHours(), r.start.getMinutes(), r.end.getHours(), r.end.getMinutes()];
    const lastRange = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls[fn.mock.calls.length - 1][0];

    it("reports the new event's range, and follows it as the form changes", () => {
      const onDraft = vi.fn();
      render(<EventModal open onClose={() => {}} onSave={() => {}} familyMembers={[]} initialStart={noon} onDraftRangeChange={onDraft} />);
      expect(hours(lastRange(onDraft))).toEqual([12, 0, 13, 0]);
      pickTime("Start time", 3, "30", "PM");
      expect(hours(lastRange(onDraft))).toEqual([15, 30, 16, 30]);
      pickTime("End time", 5, "00", "PM");
      expect(hours(lastRange(onDraft))).toEqual([15, 30, 17, 0]);
    });

    it("reports nothing for an existing event", () => {
      const onDraft = vi.fn();
      const existing: CalendarEvent = { id: "e1", title: "Dentist", start_time: noon.toISOString(), end_time: new Date(2026, 10, 1, 13, 0).toISOString() };
      render(<EventModal open onClose={() => {}} onSave={() => {}} familyMembers={[]} event={existing} onDraftRangeChange={onDraft} />);
      expect(lastRange(onDraft)).toBeNull();
    });

    it("never reports the previous form's range when the dialog is reopened", () => {
      const onDraft = vi.fn();
      const props = { onClose: () => {}, onSave: () => {}, familyMembers: [], onDraftRangeChange: onDraft };
      const { rerender } = render(<EventModal open initialStart={noon} {...props} />);
      rerender(<EventModal open={false} initialStart={noon} {...props} />);
      const before = onDraft.mock.calls.length;
      rerender(<EventModal open initialStart={new Date(2026, 10, 5, 15, 0)} {...props} />);
      const reopened = onDraft.mock.calls.slice(before).map((c) => c[0]);
      expect(reopened.length).toBeGreaterThan(0);
      for (const range of reopened) expect(hours(range)).toEqual([15, 0, 16, 0]);
    });

    it("clears the highlight when the form closes", () => {
      const onDraft = vi.fn();
      const props = { onClose: () => {}, onSave: () => {}, familyMembers: [], initialStart: noon, onDraftRangeChange: onDraft };
      const { rerender } = render(<EventModal open {...props} />);
      expect(lastRange(onDraft)).not.toBeNull();
      rerender(<EventModal open={false} {...props} />);
      expect(lastRange(onDraft)).toBeNull();
    });
  });

  describe("deleting", () => {
    const event: CalendarEvent = {
      id: "e1",
      title: "Dentist",
      start_time: new Date(2026, 10, 1, 10, 0).toISOString(),
      end_time: new Date(2026, 10, 1, 11, 0).toISOString(),
    };

    function openDelete(onDelete: (id: string) => void) {
      render(<EventModal open onClose={() => {}} onSave={() => {}} onDelete={onDelete} event={event} familyMembers={[]} />);
      fireEvent.click(screen.getByRole("button", { name: "Edit event" }));
      fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    }

    it("asks in an in-app dialog, not the browser's confirm box", () => {
      const confirm = vi.spyOn(window, "confirm");
      const onDelete = vi.fn();
      openDelete(onDelete);
      const dialog = screen.getByRole("dialog", { name: "Delete event?" });
      expect(dialog.textContent).toContain("Dentist");
      expect(onDelete).not.toHaveBeenCalled();
      expect(confirm).not.toHaveBeenCalled();
      fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
      expect(onDelete).toHaveBeenCalledWith("e1");
    });

    it("keeps the event when cancelled", () => {
      const onDelete = vi.fn();
      openDelete(onDelete);
      const dialog = screen.getByRole("dialog", { name: "Delete event?" });
      fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
      expect(onDelete).not.toHaveBeenCalled();
    });
  });
});
