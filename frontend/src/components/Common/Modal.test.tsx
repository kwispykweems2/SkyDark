import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import Modal from "./Modal";

afterEach(cleanup);
describe("Modal", () => {
  it("names the dialog, contains keyboard focus, and closes on Escape", async () => {
    const close = vi.fn();
    render(<Modal open onClose={close} title="Edit event"><input aria-label="Title" /><button>Save</button></Modal>);
    const dialog = screen.getByRole("dialog", { name: "Edit event" });
    await waitFor(() => expect(document.activeElement).toBe(dialog));
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Close" }));
    screen.getByRole("button", { name: "Save" }).focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Close" }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(close).toHaveBeenCalledOnce();
  });

  describe("space above the system bar", () => {
    // jsdom does no layout, so these check the classes that give the spacing.
    it("keeps a side panel's content clear of the system bar", () => {
      render(<Modal open onClose={() => {}} title="Add Event" variant="slideRight"><p>Body</p></Modal>);
      const body = screen.getByText("Body").parentElement as HTMLElement;
      expect(body.className).toContain("pb-[var(--sk-dialog-bottom)]");
      expect(body.className).toContain("overflow-auto");
    });

    it("keeps a centered dialog's whole box above the system bar, and no extra padding inside", () => {
      render(<Modal open onClose={() => {}} title="Delete event?" variant="center"><p>Body</p></Modal>);
      const dialog = screen.getByRole("dialog", { name: "Delete event?" });
      expect(dialog.className).toContain("max-h-[calc(100dvh-1rem-var(--sk-dialog-bottom))]");
      expect((dialog.parentElement as HTMLElement).className).toContain("pb-[var(--sk-dialog-bottom)]");
      expect((screen.getByText("Body").parentElement as HTMLElement).className).not.toContain("--sk-dialog-bottom");
    });
  });
});
