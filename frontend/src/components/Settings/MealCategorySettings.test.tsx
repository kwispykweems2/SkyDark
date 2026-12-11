import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { Connection } from "home-assistant-js-websocket";
import MealCategorySettings from "./MealCategorySettings";
import { PROFILE_COLORS } from "../../config/theme";
import * as api from "../../lib/skyDarkApi";

vi.mock("../../lib/skyDarkApi", () => ({
  serviceAddMealCategory: vi.fn(),
  serviceUpdateMealCategory: vi.fn(),
  serviceDeleteMealCategory: vi.fn(),
}));

const conn = {} as Connection;
const categories = [
  { id: "c1", name: "Pasta", color: PROFILE_COLORS[0], position: 0 },
  { id: "c2", name: "Soup", color: "#123456", position: 1 },
  { id: "c3", name: "Grill", color: PROFILE_COLORS[3], position: 2 },
];
const recipes = [
  { id: "r1", name: "Spaghetti", category_id: "c1" },
  { id: "r2", name: "Lasagna", category_id: "c1" },
  { id: "r3", name: "Chili", category_id: "c2" },
  { id: "r4", name: "Toast", category_id: null },
];

const onChanged = vi.fn();

function setup(props: Partial<React.ComponentProps<typeof MealCategorySettings>> = {}) {
  render(<MealCategorySettings conn={conn} categories={categories} recipes={recipes} onChanged={onChanged} {...props} />);
}

beforeEach(() => {
  vi.mocked(api.serviceAddMealCategory).mockResolvedValue(undefined);
  vi.mocked(api.serviceUpdateMealCategory).mockResolvedValue(undefined);
  vi.mocked(api.serviceDeleteMealCategory).mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("MealCategorySettings", () => {
  it("lists categories in order with how many meals each holds", () => {
    setup();
    const items = screen.getAllByRole("listitem");
    expect(items.map((li) => li.textContent)).toEqual(["Pasta2 meals", "Soup1 meal", "Grill0 meals"]);
  });

  it("adds a category with a name and a color not already in use", async () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "+ Add category" }));
    const add = await screen.findByRole("button", { name: "Add" });
    expect((add as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "  Salads " } });
    // PROFILE_COLORS[0] and [3] are taken, so the first free one is preselected.
    expect(screen.getByRole("button", { name: `Color ${PROFILE_COLORS[1]}` }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: `Color ${PROFILE_COLORS[5]}` }));
    fireEvent.click(add);
    await waitFor(() => expect(api.serviceAddMealCategory).toHaveBeenCalledWith(conn, { name: "Salads", color: PROFILE_COLORS[5] }));
    await waitFor(() => expect(onChanged).toHaveBeenCalledOnce());
    await waitFor(() => expect(screen.queryByRole("button", { name: "Add" })).toBeNull());
  });

  it("renames and recolors, sending only what changed, and keeps an off-palette color selectable", async () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Edit Soup" }));
    const save = await screen.findByRole("button", { name: "Save" });
    expect((save as HTMLButtonElement).disabled).toBe(true); // nothing changed yet
    expect(screen.getByRole("button", { name: "Color #123456" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Soups" } });
    fireEvent.click(save);
    await waitFor(() => expect(api.serviceUpdateMealCategory).toHaveBeenCalledWith(conn, { category_id: "c2", name: "Soups" }));

    await waitFor(() => expect(screen.queryByRole("button", { name: "Save" })).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Edit Soup" }));
    fireEvent.click(await screen.findByRole("button", { name: `Color ${PROFILE_COLORS[7]}` }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(api.serviceUpdateMealCategory).toHaveBeenLastCalledWith(conn, { category_id: "c2", color: PROFILE_COLORS[7] })
    );
  });

  it("will not save a name another category already uses", async () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Edit Soup" }));
    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "pasta" } });
    expect(screen.getByText("There is already a category with this name.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("reorders with the arrow buttons by moving to the neighbouring position", async () => {
    setup();
    expect((screen.getByRole("button", { name: "Move Pasta up" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Move Grill down" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Move Soup down" }));
    await waitFor(() => expect(api.serviceUpdateMealCategory).toHaveBeenCalledWith(conn, { category_id: "c2", position: 2 }));
    fireEvent.click(screen.getByRole("button", { name: "Move Soup up" }));
    await waitFor(() => expect(api.serviceUpdateMealCategory).toHaveBeenLastCalledWith(conn, { category_id: "c2", position: 0 }));
    expect(onChanged).toHaveBeenCalledTimes(2);
  });

  it("asks before deleting and says how many meals become uncategorised", async () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Delete Pasta" }));
    const dialog = await screen.findByRole("dialog", { name: "Delete Pasta?" });
    expect(within(dialog).getByText(/2 meals in this category will stay in the meal library, uncategorised/)).toBeTruthy();
    expect(api.serviceDeleteMealCategory).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(api.serviceDeleteMealCategory).toHaveBeenCalledWith(conn, "c1"));
    await waitFor(() => expect(onChanged).toHaveBeenCalledOnce());
  });

  it("shows a failure from the server instead of closing the dialog", async () => {
    vi.mocked(api.serviceAddMealCategory).mockRejectedValue({ message: "Name too long" });
    setup();
    fireEvent.click(screen.getByRole("button", { name: "+ Add category" }));
    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "Desserts" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(await screen.findByText("Name too long")).toBeTruthy();
    expect(onChanged).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Name")).toBeTruthy();
  });

  it("is read-only when not connected to Home Assistant", () => {
    setup({ conn: null });
    expect(screen.getByText(/isn't connected to right now/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "+ Add category" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Edit Pasta" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
