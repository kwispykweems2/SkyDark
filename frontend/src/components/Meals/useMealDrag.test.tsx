import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { GHOST_LIFT_PX, useMealDrag, type DropCell } from "./useMealDrag";

function Harness({ onDrop }: { onDrop: (payload: string, cell: DropCell) => void }) {
  const { dragSource, ghost } = useMealDrag<string>({ canDrop: () => true, onDrop });
  return (
    <div>
      <div data-testid="meal" {...dragSource("tacos", "Tacos")}>
        Tacos
      </div>
      <div data-testid="dinner" data-meal-drop="2026-12-09|Dinner" />
      <div data-testid="lunch" data-meal-drop="2026-12-09|Lunch" />
      {ghost}
    </div>
  );
}

const FINGER = { x: 400, y: 500 };
let elementFromPoint: Mock<[number, number], Element | null>;

beforeEach(() => {
  elementFromPoint = vi.fn<[number, number], Element | null>(() => null);
  (document as unknown as { elementFromPoint: unknown }).elementFromPoint = elementFromPoint;
});
afterEach(() => {
  cleanup();
});

/** Press on the meal with a mouse, then move the pointer to FINGER (past the drag threshold). */
function dragTo(point: { x: number; y: number }) {
  fireEvent.mouseDown(screen.getByTestId("meal"), { button: 0, clientX: 10, clientY: 10 });
  fireEvent.mouseMove(window, { clientX: point.x, clientY: point.y });
}

describe("useMealDrag drop position", () => {
  it("drops where the floating card is (above the finger), not where the finger is", () => {
    const onDrop = vi.fn();
    render(<Harness onDrop={onDrop} />);
    const dinner = screen.getByTestId("dinner");
    const lunch = screen.getByTestId("lunch");
    // Lunch is under the card's centre; Dinner is under the finger.
    elementFromPoint.mockImplementation((_x: number, y: number) => (y === FINGER.y - GHOST_LIFT_PX ? lunch : y === FINGER.y ? dinner : null));

    dragTo(FINGER);
    fireEvent.mouseUp(window);

    expect(onDrop).toHaveBeenCalledOnce();
    expect(onDrop).toHaveBeenCalledWith("tacos", { date: "2026-12-09", mealType: "Lunch" });
  });

  it("does not drop when only the finger (not the card) is over a cell", () => {
    const onDrop = vi.fn();
    render(<Harness onDrop={onDrop} />);
    const dinner = screen.getByTestId("dinner");
    elementFromPoint.mockImplementation((_x: number, y: number) => (y === FINGER.y ? dinner : null));

    dragTo(FINGER);
    fireEvent.mouseUp(window);

    expect(onDrop).not.toHaveBeenCalled();
  });

  it("draws the card at the same point it aims with", () => {
    render(<Harness onDrop={vi.fn()} />);
    dragTo(FINGER);
    const ghost = document.querySelector<HTMLElement>(".fixed.z-\\[60\\]");
    expect(ghost).not.toBeNull();
    expect(ghost!.style.top).toBe(`${FINGER.y - GHOST_LIFT_PX}px`);
    expect(ghost!.style.left).toBe(`${FINGER.x}px`);
    // The lookup used that same point.
    expect(elementFromPoint).toHaveBeenLastCalledWith(FINGER.x, FINGER.y - GHOST_LIFT_PX);
  });
});
