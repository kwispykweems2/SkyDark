import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { DateField, TimeField, parseHm } from "./DateTimePickers";

afterEach(cleanup);

describe("DateField", () => {
  it("shows the date and picks a day from a month grid", () => {
    const onChange = vi.fn();
    render(<DateField label="Start date" value="2026-12-14" onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Start date: Mon, Dec 14, 2026" }));
    const dialog = screen.getByRole("dialog", { name: "Start date" });
    expect(within(dialog).getByText("December 2026")).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "Monday, December 14, 2026" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(within(dialog).getByRole("button", { name: "Wednesday, December 16, 2026" }));
    expect(onChange).toHaveBeenCalledWith("2026-12-16");
  });

  it("moves between months", () => {
    const onChange = vi.fn();
    render(<DateField label="Date" value="2026-12-14" onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: /^Date:/ }));
    const dialog = screen.getByRole("dialog", { name: "Date" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Next month" }));
    expect(within(dialog).getByText("January 2027")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Friday, January 15, 2027" }));
    expect(onChange).toHaveBeenCalledWith("2027-01-15");
  });

  it("does not allow days before the minimum", () => {
    const onChange = vi.fn();
    render(<DateField label="End date" value="2026-12-14" min="2026-12-14" onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: /^End date:/ }));
    const dialog = screen.getByRole("dialog", { name: "End date" });
    const before = within(dialog).getByRole("button", { name: "Sunday, December 13, 2026" }) as HTMLButtonElement;
    expect(before.disabled).toBe(true);
    fireEvent.click(before);
    expect(onChange).not.toHaveBeenCalled();
    expect((within(dialog).getByRole("button", { name: "Monday, December 14, 2026" }) as HTMLButtonElement).disabled).toBe(false);
  });
});

describe("TimeField", () => {
  function open(value: string, onChange = vi.fn()) {
    render(<TimeField label="Start time" value={value} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: /^Start time:/ }));
    return { onChange, dialog: screen.getByRole("dialog", { name: "Start time" }) };
  }

  it("shows a 12-hour time", () => {
    render(<TimeField label="Start time" value="15:15" onChange={() => {}} />);
    expect(screen.getByRole("button", { name: "Start time: 3:15 PM" })).toBeTruthy();
  });

  it("changes hour, minute and AM/PM, and returns 24-hour time", () => {
    const { onChange, dialog } = open("09:00");
    fireEvent.click(within(dialog).getByRole("button", { name: "Hour 4" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Minute 45" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "PM" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Done" }));
    expect(onChange).toHaveBeenCalledWith("16:45");
  });

  it("treats 12 AM as 00:00 and 12 PM as 12:00", () => {
    const first = open("09:00");
    fireEvent.click(within(first.dialog).getByRole("button", { name: "Hour 12" }));
    fireEvent.click(within(first.dialog).getByRole("button", { name: "AM" }));
    fireEvent.click(within(first.dialog).getByRole("button", { name: "Done" }));
    expect(first.onChange).toHaveBeenCalledWith("00:00");
    cleanup();
    const second = open("09:00");
    fireEvent.click(within(second.dialog).getByRole("button", { name: "Hour 12" }));
    fireEvent.click(within(second.dialog).getByRole("button", { name: "PM" }));
    fireEvent.click(within(second.dialog).getByRole("button", { name: "Done" }));
    expect(second.onChange).toHaveBeenCalledWith("12:00");
  });

  it("leaves the value alone when cancelled", () => {
    const { onChange, dialog } = open("09:00");
    fireEvent.click(within(dialog).getByRole("button", { name: "Hour 2" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it("parses HH:mm and ignores seconds", () => {
    expect(parseHm("23:59:59")).toEqual({ hour: 23, minute: 59 });
    expect(parseHm("")).toBeNull();
    expect(parseHm("24:00")).toBeNull();
  });
});
