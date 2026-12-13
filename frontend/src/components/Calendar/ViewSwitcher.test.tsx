import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import ViewSwitcher from "./ViewSwitcher";

afterEach(cleanup);

describe("View switcher", () => {
  it("shows the current view and lists all four views when opened", () => {
    render(<ViewSwitcher value="month" onChange={() => {}} />);
    const button = screen.getByRole("button", { name: "Calendar view" });
    expect(button.textContent).toContain("Month");
    fireEvent.click(button);
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Agenda", "Month", "Week", "Day"]);
    expect(screen.getByRole("option", { name: "Month" }).getAttribute("aria-selected")).toBe("true");
  });

  it("changes the view and closes the list when an option is chosen", () => {
    const onChange = vi.fn();
    render(<ViewSwitcher value="month" onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Calendar view" }));
    fireEvent.click(screen.getByRole("option", { name: "Week" }));
    expect(onChange).toHaveBeenCalledWith("week");
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("closes on Escape", () => {
    render(<ViewSwitcher value="day" onChange={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Calendar view" }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
  });
});
