import { useEffect, useRef, useState } from "react";

export type CalendarViewMode = "agenda" | "month" | "week" | "day";

const OPTIONS: { value: CalendarViewMode; label: string }[] = [
  { value: "agenda", label: "Agenda" },
  { value: "month", label: "Month" },
  { value: "week", label: "Week" },
  { value: "day", label: "Day" },
];

interface ViewSwitcherProps {
  value: CalendarViewMode;
  onChange: (value: CalendarViewMode) => void;
}

/** Touch-friendly replacement for a native <select>: same look as the Filter button and its popup. */
export default function ViewSwitcher({ value, onChange }: ViewSwitcherProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const current = OPTIONS.find((o) => o.value === value) ?? OPTIONS[0];

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`btn-ghost min-h-[44px] sm:min-h-[48px] min-w-0 sm:min-w-[7.5rem] px-2.5 sm:px-3.5 gap-1.5 ${
          open ? "bg-skydark-accent-bg text-skydark-accent hover:bg-skydark-accent-bg" : ""
        }`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Calendar view"
      >
        {current.label}
        <span className="text-xs opacity-80">▼</span>
      </button>
      {open && (
        <div
          role="listbox"
          aria-label="Calendar view"
          className="absolute top-full right-0 mt-1 p-2 bg-white rounded-2xl shadow-skydark-modal border border-gray-100 z-50 min-w-[11rem]"
        >
          {OPTIONS.map((o) => {
            const selected = o.value === value;
            return (
              <button
                key={o.value}
                type="button"
                role="option"
                aria-selected={selected}
                onClick={() => {
                  onChange(o.value);
                  setOpen(false);
                }}
                className={`w-full min-h-[52px] px-4 rounded-xl flex items-center justify-between gap-3 text-base font-medium transition-colors ${
                  selected
                    ? "bg-skydark-accent-bg text-skydark-accent"
                    : "text-skydark-text hover:bg-gray-100 active:bg-gray-200"
                }`}
              >
                {o.label}
                {selected && (
                  <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M5 13l4 4L19 7" />
                  </svg>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
