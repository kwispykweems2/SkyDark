import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Connection } from "home-assistant-js-websocket";
import MealTimeSettings from "./MealTimeSettings";
import type { MealTimeSettings as Settings } from "../../lib/mealTimes";
import * as api from "../../lib/skyDarkApi";

vi.mock("../../lib/skyDarkApi", () => ({ updateConfig: vi.fn() }));

const conn = {} as Connection;
const onChanged = vi.fn();

function setup(settings: Settings = {}, props: Partial<React.ComponentProps<typeof MealTimeSettings>> = {}) {
  render(<MealTimeSettings conn={conn} settings={settings} onChanged={onChanged} {...props} />);
}
const nameBox = (key: string) => screen.getByLabelText(`Name for ${key}`) as HTMLInputElement;

beforeEach(() => {
  vi.mocked(api.updateConfig).mockResolvedValue({ config: {} });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("MealTimeSettings", () => {
  it("shows the four meal times with their current names and shown/hidden state", () => {
    setup({ Lunch: { label: "Midday" }, Snacks: { hidden: true } });
    expect(["Breakfast", "Lunch", "Dinner", "Snacks"].map((k) => nameBox(k).value)).toEqual(["Breakfast", "Midday", "Dinner", "Snacks"]);
    expect(screen.getByRole("switch", { name: "Show Midday in the planner" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("switch", { name: "Show Snacks in the planner" }).getAttribute("aria-checked")).toBe("false");
  });

  it("renames a meal time when you finish typing, keeping the other settings", async () => {
    setup({ Snacks: { hidden: true } });
    fireEvent.change(nameBox("Dinner"), { target: { value: "  Supper  " } });
    fireEvent.blur(nameBox("Dinner"));
    await waitFor(() =>
      expect(api.updateConfig).toHaveBeenCalledWith(conn, { meal_times: { Snacks: { hidden: true }, Dinner: { label: "Supper" } } })
    );
    await waitFor(() => expect(onChanged).toHaveBeenCalledOnce());
  });

  it("goes back to the standard name when the field is cleared", async () => {
    setup({ Lunch: { label: "Midday" } });
    fireEvent.change(nameBox("Lunch"), { target: { value: "" } });
    fireEvent.blur(nameBox("Lunch"));
    await waitFor(() => expect(api.updateConfig).toHaveBeenCalledWith(conn, { meal_times: { Lunch: { label: "Lunch" } } }));
  });

  it("does not save when nothing changed, and refuses a name another meal time uses", async () => {
    setup();
    fireEvent.blur(nameBox("Lunch"));
    fireEvent.change(nameBox("Lunch"), { target: { value: "dinner" } });
    fireEvent.blur(nameBox("Lunch"));
    expect(await screen.findByText("Each meal time needs a different name.")).toBeTruthy();
    expect(api.updateConfig).not.toHaveBeenCalled();
    expect(nameBox("Lunch").value).toBe("Lunch");
  });

  it("hides and shows a meal time with its switch", async () => {
    setup({ Dinner: { label: "Supper" } });
    fireEvent.click(screen.getByRole("switch", { name: "Show Breakfast in the planner" }));
    await waitFor(() =>
      expect(api.updateConfig).toHaveBeenLastCalledWith(conn, { meal_times: { Dinner: { label: "Supper" }, Breakfast: { hidden: true } } })
    );
    cleanup();
    setup({ Snacks: { hidden: true } });
    fireEvent.click(screen.getByRole("switch", { name: "Show Snacks in the planner" }));
    await waitFor(() => expect(api.updateConfig).toHaveBeenLastCalledWith(conn, { meal_times: { Snacks: { hidden: false } } }));
  });

  it("will not let the last visible meal time be hidden", () => {
    setup({ Breakfast: { hidden: true }, Lunch: { hidden: true }, Snacks: { hidden: true } });
    const dinner = screen.getByRole("switch", { name: "Show Dinner in the planner" }) as HTMLButtonElement;
    expect(dinner.disabled).toBe(true);
    expect((screen.getByRole("switch", { name: "Show Lunch in the planner" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("shows a server error and puts the old name back", async () => {
    vi.mocked(api.updateConfig).mockRejectedValue({ message: "Names can be at most 20 characters." });
    setup();
    fireEvent.change(nameBox("Lunch"), { target: { value: "Midday" } });
    fireEvent.blur(nameBox("Lunch"));
    expect(await screen.findByText("Names can be at most 20 characters.")).toBeTruthy();
    expect(onChanged).not.toHaveBeenCalled();
    await waitFor(() => expect(nameBox("Lunch").value).toBe("Lunch"));
  });

  it("is read-only when not connected to Home Assistant", () => {
    setup({}, { conn: null });
    expect(screen.getByText(/isn't connected to right now/)).toBeTruthy();
    expect(nameBox("Lunch").disabled).toBe(true);
    expect((screen.getByRole("switch", { name: "Show Lunch in the planner" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
