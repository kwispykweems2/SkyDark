/**
 * Simple one-colour line icons for the Meals section.
 * All icons draw with `currentColor`, so set the colour with a text-* class.
 */
import type { ReactElement, ReactNode } from "react";

interface IconProps {
  className?: string;
}

function Svg({ className, children }: IconProps & { children: ReactNode }) {
  return (
    <svg
      className={className}
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {children}
    </svg>
  );
}

export function PencilIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4z" />
      <path d="M14.5 5.5l3 3" />
    </Svg>
  );
}

/* ---------- default meal pictures (used when a meal has no photo) ---------- */

const DEFAULT_MEAL_ICONS: Array<(p: IconProps) => ReactElement> = [
  // Plate with fork and knife
  ({ className }) => (
    <Svg className={className}>
      <circle cx="12" cy="12" r="5" />
      <path d="M3 4v4a1.5 1.5 0 0 0 3 0V4M4.5 4v16" />
      <path d="M21 20V4c-1.7 1-2.5 3.5-2.5 7H21" />
    </Svg>
  ),
  // Soup bowl with steam
  ({ className }) => (
    <Svg className={className}>
      <path d="M3 11h18a9 8 0 0 1-18 0z" />
      <path d="M9 21h6" />
      <path d="M9 3c-1 1 1 2.5 0 4.5M13 3c-1 1 1 2.5 0 4.5" />
    </Svg>
  ),
  // Pizza slice
  ({ className }) => (
    <Svg className={className}>
      <path d="M12 21L3.5 6.5c5.5-3 11.5-3 17 0z" />
      <path d="M5.5 9.5c4.2-2 8.8-2 13 0" />
      <circle cx="10" cy="11.5" r="1" />
      <circle cx="14" cy="12.5" r="1" />
      <circle cx="12" cy="16" r="1" />
    </Svg>
  ),
  // Burger
  ({ className }) => (
    <Svg className={className}>
      <path d="M4 10a8 6 0 0 1 16 0z" />
      <path d="M3 13.5c1.5-1 3-1 4.5 0s3 1 4.5 0 3-1 4.5 0 3 1 4.5 0" />
      <path d="M4.5 17h15v.5a2.5 2.5 0 0 1-2.5 2.5H7a2.5 2.5 0 0 1-2.5-2.5z" />
    </Svg>
  ),
  // Coffee cup
  ({ className }) => (
    <Svg className={className}>
      <path d="M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z" />
      <path d="M16 10.5h1.5a2.5 2.5 0 0 1 0 5H16" />
      <path d="M3 22h14" />
      <path d="M8 2.5c-1 1 1 2 0 3.5M12 2.5c-1 1 1 2 0 3.5" />
    </Svg>
  ),
  // Fish
  ({ className }) => (
    <Svg className={className}>
      <path d="M2.5 12c3.5-5.5 10.5-6 14.5 0-4 6-11 5.5-14.5 0z" />
      <path d="M17 12l4.5-4v8z" />
      <circle cx="7.5" cy="11" r=".75" />
    </Svg>
  ),
  // Fried egg
  ({ className }) => (
    <Svg className={className}>
      <path d="M13 3c4 0 7.5 2.5 7.5 6.5 0 2.5-1.5 3.5-1.5 5.5 0 3-3 5.5-7 5.5S3.5 18 3.5 14 6 9.5 8 7s2-4 5-4z" />
      <circle cx="12" cy="12.5" r="3" />
    </Svg>
  ),
  // Carrot
  ({ className }) => (
    <Svg className={className}>
      <path d="M3 21c1.5-5 5-10.5 8.5-13l4.5 4.5C13.5 16 8 19.5 3 21z" />
      <path d="M8 15l1.5 1.5M10 11.5l1.5 1.5" />
      <path d="M14.5 9.5L16 3M14.5 9.5L21 8M14.5 9.5l4.5-4.5" />
    </Svg>
  ),
  // Salad bowl
  ({ className }) => (
    <Svg className={className}>
      <path d="M3 12h18a9 8 0 0 1-18 0z" />
      <path d="M7.5 12c0-4 2-6.5 5.5-7.5 0 3.5-1.5 6.5-5.5 7.5" />
      <path d="M13 12c.5-2.5 2.5-4 6-4-.5 2.5-2.5 4-6 4" />
    </Svg>
  ),
  // Apple
  ({ className }) => (
    <Svg className={className}>
      <path d="M12 7.5c-2-1.5-7.5-1.5-7.5 4.5 0 5 3.5 10 7.5 8.5 4 1.5 7.5-3.5 7.5-8.5 0-6-5.5-6-7.5-4.5z" />
      <path d="M12 7.5c0-2 .8-3.8 2.5-4.5" />
      <path d="M12.5 5.5c1.5-1.5 3.5-1.5 4.5-.5-1 1.5-3 1.5-4.5.5" />
    </Svg>
  ),
];

/** Number of built-in default meal pictures. */
export const DEFAULT_MEAL_ICON_COUNT = DEFAULT_MEAL_ICONS.length;

/**
 * Pick a default picture for a meal. The choice looks random but is stable:
 * it comes from a hash of the seed (recipe id, or meal id for one-off meals),
 * so a meal keeps the same picture across refreshes and on every day it is planned.
 */
export function defaultMealIconIndex(seed: string | undefined): number {
  const s = seed ?? "";
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % DEFAULT_MEAL_ICONS.length;
}

export function DefaultMealIcon({ seed, className }: IconProps & { seed: string | undefined }) {
  const Icon = DEFAULT_MEAL_ICONS[defaultMealIconIndex(seed)];
  return <Icon className={className} />;
}

interface MealPictureProps {
  imageUrl?: string;
  /** Recipe id (or meal id for one-off meals); picks the default picture. */
  seed: string | undefined;
  /** Size/shape classes for the picture box, e.g. "w-10 h-10 rounded". */
  className?: string;
  /** Size classes for the default icon inside the box. */
  iconClassName?: string;
}

/** The meal's photo when it has one, otherwise its default one-colour icon. */
export function MealPicture({ imageUrl, seed, className = "", iconClassName = "w-1/2 h-1/2" }: MealPictureProps) {
  if (imageUrl) {
    return <img src={imageUrl} alt="" className={`${className} object-cover`} />;
  }
  return (
    <div className={`${className} bg-skydark-accent-bg text-skydark-accent flex items-center justify-center`}>
      <DefaultMealIcon seed={seed} className={iconClassName} />
    </div>
  );
}
