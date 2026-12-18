import { useEffect, useRef } from "react";
import { NavLink, useLocation } from "react-router-dom";
import {
  LogoIcon,
  CalendarIcon,
  ListsIcon,
  CheckIcon,
  StarIcon,
  MealsIcon,
  PhotosIcon,
  SettingsIcon,
} from "./SidebarIcons";

function ShoppingIcon() {
  return (
    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" />
    </svg>
  );
}

export const navItems = [
  { path: "/calendar", label: "Calendar", Icon: CalendarIcon },
  { path: "/lists", label: "Lists", Icon: ListsIcon },
  { path: "/tasks", label: "Chores", Icon: CheckIcon },
  { path: "/rewards", label: "Rewards", Icon: StarIcon },
  { path: "/meals", label: "Meals", Icon: MealsIcon },
  { path: "/shopping", label: "Meal Prep", Icon: ShoppingIcon },
  { path: "/photos", label: "Photos", Icon: PhotosIcon },
  { path: "/settings", label: "Settings", Icon: SettingsIcon },
];

export default function Sidebar({ mobile = false }: { mobile?: boolean }) {
  const mobileNavRef = useRef<HTMLElement>(null);
  const { pathname } = useLocation();
  // Keep the current page's button visible in the scrolling mobile bar.
  useEffect(() => {
    if (!mobile) return;
    const nav = mobileNavRef.current;
    const active = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (nav && active) nav.scrollLeft = active.offsetLeft - (nav.clientWidth - active.offsetWidth) / 2;
  }, [mobile, pathname]);
  // Desktop/tablet rail: icon with a short label underneath, so nothing is a guessing game.
  const nav = (
    <div className="flex flex-col items-center gap-1 w-full px-2">
      {navItems.map(({ path, label, Icon }) => (
        <NavLink
          key={path}
          to={path}
          className={({ isActive }) =>
            `w-full flex flex-col items-center justify-center gap-1 rounded-xl py-2 transition-colors ${
              isActive
                ? "bg-skydark-accent-bg text-skydark-accent"
                : "text-skydark-text-secondary hover:bg-gray-100 hover:text-skydark-text"
            }`
          }
        >
          <Icon />
          <span className="text-[11px] font-medium leading-tight text-center">{label}</span>
        </NavLink>
      ))}
    </div>
  );

  if (mobile) {
    return (
      <nav
        ref={mobileNavRef}
        className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-gray-200 bg-skydark-bg pt-1 pb-[calc(0.25rem+var(--sk-safe-bottom))] flex overflow-x-auto overscroll-x-contain hide-scrollbar"
        aria-label="Mobile navigation"
      >
        {navItems.map(({ path, label, Icon }) => (
          <NavLink
            key={path}
            to={path}
            className={({ isActive }) =>
              `min-h-[56px] min-w-[76px] flex-1 shrink-0 px-2 flex flex-col items-center justify-center gap-1 text-[11px] font-medium whitespace-nowrap ${
                isActive ? "text-skydark-accent bg-skydark-accent-bg" : "text-skydark-text-secondary"
              }`
            }
          >
            <Icon />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>
    );
  }

  return (
    <aside
      className="hidden md:flex flex-col items-center py-4 flex-shrink-0 border-r border-gray-200 bg-white w-[88px] overflow-y-auto"
      aria-label="Main navigation"
    >
      <div className="mb-4 flex items-center justify-center text-skydark-accent" aria-hidden>
        <LogoIcon className="w-8 h-8" />
      </div>
      {nav}
    </aside>
  );
}
