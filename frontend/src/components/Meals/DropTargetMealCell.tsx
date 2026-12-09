import type { ReactNode } from "react";
import { dropAttr } from "./useMealDrag";

interface DropTargetMealCellProps {
  date: string;
  mealType: string;
  /** From useMealDrag().overState: a drag is over this cell and may ("ok") or may not ("blocked") drop. */
  over: "ok" | "blocked" | null;
  children: ReactNode;
}

/** A planner cell that meals can be dropped on (see useMealDrag). */
export default function DropTargetMealCell({ date, mealType, over, children }: DropTargetMealCellProps) {
  return (
    <div
      data-meal-drop={dropAttr(date, mealType)}
      className={`h-full min-h-[60px] rounded-card ${
        over === "ok" ? "ring-2 ring-skydark-accent ring-offset-2" : over === "blocked" ? "ring-2 ring-red-400 ring-offset-2" : ""
      }`}
    >
      {children}
    </div>
  );
}
