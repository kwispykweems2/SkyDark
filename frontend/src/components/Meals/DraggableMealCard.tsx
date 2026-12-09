import type { CSSProperties, MouseEvent, TouchEvent } from "react";
import type { MealRecipe } from "../../types/meals";
import { MealPicture } from "./MealIcons";

/** Props from useMealDrag().dragSource(...). */
export interface DragSourceProps {
  onTouchStart: (e: TouchEvent) => void;
  onMouseDown: (e: MouseEvent) => void;
  style: CSSProperties;
  draggable: boolean;
}

interface DraggableMealCardProps {
  recipe: MealRecipe;
  /** Called when the card is tapped without dragging (e.g. to view the recipe). */
  onRecipeClick?: (recipe: MealRecipe) => void;
  dragProps: DragSourceProps;
  /** True while this card is being dragged. */
  isDragging?: boolean;
}

export default function DraggableMealCard({ recipe, onRecipeClick, dragProps, isDragging }: DraggableMealCardProps) {
  const handleClick = () => onRecipeClick?.(recipe);

  return (
    <div
      {...dragProps}
      role="button"
      tabIndex={0}
      onClick={handleClick}
      onKeyDown={(e) => e.key === "Enter" && handleClick()}
      className="flex-shrink-0 w-28 rounded-xl border-2 border-gray-200 bg-white shadow-sm overflow-hidden cursor-grab active:cursor-grabbing hover:border-skydark-accent hover:shadow-md transition-all"
      style={{ ...dragProps.style, opacity: isDragging ? 0.5 : 1 }}
    >
      <div className="aspect-square w-full bg-gray-100">
        <MealPicture
          imageUrl={recipe.imageUrl}
          seed={recipe.id}
          className="w-full h-full"
          iconClassName="w-1/2 h-1/2"
        />
      </div>
      <p className="p-2 text-xs font-medium text-skydark-text text-center line-clamp-2 break-words min-h-[2rem]" title={recipe.name}>
        {recipe.name}
      </p>
    </div>
  );
}
