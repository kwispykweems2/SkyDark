import type { ReactNode } from "react";
import { MealPicture } from "./MealIcons";
import { parseSteps } from "../../lib/mealSteps";
import type { MealIngredient } from "../../types/meals";

/** Layout classes shared with the fullscreen edit form so both line up the same way. */
export const WIDE_GRID =
  "grid gap-6 flex-1 min-h-0 grid-cols-2 grid-rows-[auto_minmax(0,1fr)] lg:grid-cols-[minmax(0,22fr)_minmax(0,33fr)_minmax(0,45fr)] lg:grid-rows-[minmax(0,1fr)]";
export const WIDE_COL = "flex flex-col gap-4 min-h-0 overflow-y-auto overscroll-contain px-1 pb-2";
export const WIDE_COL1 = `${WIDE_COL} col-span-2 lg:col-span-1 max-h-[45vh] lg:max-h-none`;

export type IngredientNote = { status: "new" | "changed" | "same"; note?: string } | null;

interface MealCookViewProps {
  name: string;
  imageUrl?: string;
  /** Seed for the default picture when there is no photo. */
  seed: string;
  category?: { name: string; color?: string };
  /** Shown under the category (e.g. "custom version of library meal"). */
  banner?: ReactNode;
  ingredients: MealIngredient[];
  /** One entry per ingredient: how it differs from the library meal, if it does. */
  ingredientNotes?: IngredientNote[];
  /** Ingredients the library has but this day removed. */
  removedIngredients?: MealIngredient[];
  instructions?: string;
  doneIngredients: Set<number>;
  doneSteps: Set<number>;
  onToggleIngredient: (index: number) => void;
  onToggleStep: (index: number) => void;
  onClearChecks: () => void;
  /** Bottom of the first column (e.g. "Remove from this day"). */
  footer?: ReactNode;
}

function CheckCircle({ done }: { done: boolean }) {
  return (
    <span
      aria-hidden
      className={`shrink-0 inline-flex items-center justify-center w-8 h-8 rounded-full border-2 ${
        done ? "bg-skydark-accent border-skydark-accent text-white" : "border-gray-300 bg-white"
      }`}
    >
      {done && (
        <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 13l4 4L19 7" />
        </svg>
      )}
    </span>
  );
}

/**
 * Fullscreen "cook from it" layout: name, category and photo on the left, then
 * ingredients, then instructions. Big text and big touch targets; tap an
 * ingredient or a step to check it off. Each column scrolls on its own.
 */
export default function MealCookView({
  name,
  imageUrl,
  seed,
  category,
  banner,
  ingredients,
  ingredientNotes,
  removedIngredients = [],
  instructions,
  doneIngredients,
  doneSteps,
  onToggleIngredient,
  onToggleStep,
  onClearChecks,
  footer,
}: MealCookViewProps) {
  const steps = parseSteps(instructions);
  const anyDone = doneIngredients.size > 0 || doneSteps.size > 0;

  return (
    <div className={WIDE_GRID}>
      <div className={WIDE_COL1}>
        <h3 className="text-3xl font-bold text-skydark-text leading-tight">{name}</h3>
        {category && (
          <span
            className="self-start rounded-full px-4 py-1 text-base font-medium text-white"
            style={{ backgroundColor: category.color || "#9CA3AF" }}
          >
            {category.name}
          </span>
        )}
        {banner}
        <MealPicture
          imageUrl={imageUrl}
          seed={seed}
          className={`w-full ${imageUrl ? "h-56" : "h-32"} rounded-xl shrink-0`}
          iconClassName="w-16 h-16"
        />
        {footer && <div className="mt-auto pt-2">{footer}</div>}
      </div>

      <div className={WIDE_COL}>
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-skydark-text-secondary uppercase tracking-wide">Ingredients</h3>
          {anyDone && (
            <button type="button" onClick={onClearChecks} className="btn-ghost text-skydark-accent hover:text-skydark-accent">
              Clear checks
            </button>
          )}
        </div>
        {ingredients.length === 0 ? (
          <p className="text-xl text-skydark-text-secondary">No ingredients</p>
        ) : (
          <ul className="space-y-1">
            {ingredients.map((ing, i) => {
              const done = doneIngredients.has(i);
              const note = ingredientNotes?.[i];
              const qty = [ing.quantity, ing.unit].filter(Boolean).join(" ");
              return (
                <li key={i}>
                  <button
                    type="button"
                    onClick={() => onToggleIngredient(i)}
                    aria-pressed={done}
                    className={`w-full flex items-center gap-4 text-left rounded-xl px-3 py-2 min-h-[56px] text-xl text-skydark-text active:bg-gray-100 ${
                      note?.status === "new" ? "bg-amber-50 ring-1 ring-amber-300" : ""
                    } ${done ? "opacity-40" : ""}`}
                  >
                    <CheckCircle done={done} />
                    <span className={`flex-1 min-w-0 ${done ? "line-through" : ""}`}>
                      {qty && <span className="font-semibold text-skydark-text-secondary mr-2">{qty}</span>}
                      {ing.name}
                    </span>
                    {note && note.status !== "same" && note.note && (
                      <span className="shrink-0 text-sm text-amber-900">{note.note}</span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {removedIngredients.length > 0 && (
          <ul className="space-y-1 text-skydark-text-secondary">
            {removedIngredients.map((ing, i) => (
              <li key={i} className="flex items-baseline gap-2 px-3 text-lg">
                <span className="line-through">
                  {[ing.quantity, ing.unit].filter(Boolean).join(" ")} {ing.name}
                </span>
                <span className="text-sm text-amber-900">removed for this day</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className={WIDE_COL}>
        <h3 className="text-sm font-semibold text-skydark-text-secondary uppercase tracking-wide">Instructions</h3>
        {steps.length === 0 ? (
          <p className="text-xl text-skydark-text-secondary">No instructions</p>
        ) : (
          <ol className="space-y-2">
            {steps.map((step, i) => {
              const done = doneSteps.has(i);
              return (
                <li key={i}>
                  <button
                    type="button"
                    onClick={() => onToggleStep(i)}
                    aria-pressed={done}
                    className={`w-full flex items-start gap-4 text-left rounded-xl px-3 py-3 min-h-[56px] text-2xl leading-snug text-skydark-text active:bg-gray-100 ${
                      done ? "opacity-40" : ""
                    }`}
                  >
                    <span
                      aria-hidden
                      className={`shrink-0 inline-flex items-center justify-center w-10 h-10 rounded-full text-lg font-bold ${
                        done ? "bg-skydark-accent text-white" : "bg-skydark-accent-bg text-skydark-accent"
                      }`}
                    >
                      {done ? (
                        <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M5 13l4 4L19 7" />
                        </svg>
                      ) : (
                        i + 1
                      )}
                    </span>
                    <span className={`flex-1 min-w-0 ${done ? "line-through" : ""}`}>{step}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </div>
  );
}
