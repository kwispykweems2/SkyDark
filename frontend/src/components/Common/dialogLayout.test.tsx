import { afterEach, describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
vi.mock("../../contexts/AppContext", () => ({ useAppContext: () => ({ addFamilyMember: vi.fn() }) }));
vi.mock("../../contexts/SkydarkDataContext", () => ({ useSkydarkDataContext: () => null }));
import EventModal from "../Calendar/EventModal";
import PinPrompt from "./PinPrompt";

vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
afterEach(cleanup);

const srcDir = join(__dirname, "..", "..");
const sourceFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? sourceFiles(path) : [path];
  });

describe("dialog forms and the system bar", () => {
  it("the Add Event form grows with its content, so its buttons keep the space below them", () => {
    // With h-full the form is only as tall as the dialog, and when its content is longer (always, on a phone) the
    // footer hangs out past the dialog's bottom padding and ends up under the Android navigation buttons.
    render(<EventModal open onClose={() => {}} onSave={() => {}} familyMembers={[]} />);
    const form = screen.getByRole("button", { name: "Add" }).closest("form") as HTMLFormElement;
    expect(form.className).toContain("min-h-full");
    expect(form.className.split(/\s+/)).not.toContain("h-full");
  });

  it("no dialog form is sized with h-full", () => {
    const offenders = sourceFiles(srcDir)
      .filter((f) => f.endsWith(".tsx") && !f.endsWith(".test.tsx"))
      .filter((f) => /<form[^>]*className="[^"]*(^|\s)h-full(\s|")/.test(readFileSync(f, "utf8")));
    expect(offenders.map((f) => f.slice(srcDir.length))).toEqual([]);
  });
});

describe("full-screen overlays and the system bar", () => {
  it("the PIN prompt stays above the system bar", () => {
    render(<PinPrompt open onClose={() => {}} onVerify={() => true} />);
    const overlay = screen.getByText("Enter PIN").closest(".fixed") as HTMLElement;
    expect(overlay.className).toContain("pb-[var(--sk-dialog-bottom)]");
  });

  it("the photo viewer keeps the picture clear of the system bar", () => {
    const source = readFileSync(join(srcDir, "views", "PhotosView.tsx"), "utf8");
    expect(source).toMatch(/aria-label="Photo viewer"/);
    expect(source).toMatch(/fixed inset-0 z-50 bg-black\/90[^"]*pb-\[var\(--sk-safe-bottom\)\]/);
  });
});
