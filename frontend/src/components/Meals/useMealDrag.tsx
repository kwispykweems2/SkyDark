/**
 * Touch-first drag and drop for the Meals planner.
 *
 * Written for the kiosk browser (WebKitGTK), where react-dnd's touch backend never
 * started a drag. Rules:
 *  - Touch: hold a meal still for HOLD_MS, then move it. Moving sooner is a normal
 *    swipe, so the grid and the popular row still scroll when you swipe on a meal.
 *  - Mouse: press and move a few pixels.
 *  - The floating copy is drawn GHOST_LIFT_PX above the finger (so it is not hidden under it).
 *    The copy is what you aim with: drop targets, and the edge auto-scroll, follow the
 *    copy's centre, not the finger.
 *  - Drop targets are elements with data-meal-drop="<yyyy-MM-dd>|<meal type>".
 *  - While dragging near the left/right edge of the scrolling grid, it scrolls; near the
 *    top/bottom of the page's scrolling area, the page scrolls.
 *  - The click that a drop would otherwise cause is swallowed.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties, MouseEvent as ReactMouseEvent, ReactNode, TouchEvent as ReactTouchEvent } from "react";

export const HOLD_MS = 300;
const TOUCH_SLOP_PX = 10;
const MOUSE_SLOP_PX = 5;
const EDGE_PX = 64;
const MAX_SCROLL_STEP = 14;
/** How far above the finger/pointer the floating copy of the meal is drawn. */
export const GHOST_LIFT_PX = 40;

export interface DropCell {
  date: string;
  mealType: string;
}

/** Nearest ancestor that scrolls vertically (falls back to the document). */
function verticalScroller(from: HTMLElement | null): HTMLElement | null {
  for (let n = from?.parentElement ?? null; n; n = n.parentElement) {
    const oy = getComputedStyle(n).overflowY;
    if ((oy === "auto" || oy === "scroll") && n.scrollHeight > n.clientHeight + 1) return n;
  }
  return (document.scrollingElement as HTMLElement | null) ?? document.documentElement;
}

/** Scroll step for a pointer `dist` px inside an edge zone (0 = outside). */
function edgeStep(dist: number): number {
  return dist > 0 ? Math.ceil((Math.min(dist, EDGE_PX) / EDGE_PX) * MAX_SCROLL_STEP) : 0;
}

export function dropAttr(date: string, mealType: string): string {
  return `${date}|${mealType}`;
}

interface DragState<P> {
  payload: P;
  label: ReactNode;
  x: number;
  y: number;
  over: DropCell | null;
  overOk: boolean;
}

interface Options<P> {
  canDrop: (payload: P, cell: DropCell) => boolean;
  onDrop: (payload: P, cell: DropCell) => void;
  /** Scrolling element to auto-scroll sideways near its edges (the planner grid). */
  scrollRef?: { readonly current: HTMLElement | null };
}

export function useMealDrag<P>({ canDrop, onDrop, scrollRef }: Options<P>) {
  const [drag, setDrag] = useState<DragState<P> | null>(null);
  const optsRef = useRef({ canDrop, onDrop, scrollRef });
  optsRef.current = { canDrop, onDrop, scrollRef };
  const lastTouchAt = useRef(0);
  const cleanupRef = useRef<(() => void) | null>(null);
  const ghostRef = useRef<HTMLDivElement>(null);

  useEffect(() => () => cleanupRef.current?.(), []);

  const begin = useCallback(
    (kind: "touch" | "mouse", startX: number, startY: number, payload: P, label: ReactNode, source: HTMLElement | null) => {
      cleanupRef.current?.();
      let active = false;
      let finished = false;
      let x = startX;
      let y = startY;
      let over: DropCell | null = null;
      let overOk = false;
      let raf = 0;
      let holdTimer = 0;
      let published = "";
      const vScroller = verticalScroller(source);

      // The point being aimed with: the centre of the floating copy (above the finger).
      const aimY = () => y - GHOST_LIFT_PX;

      const hitTest = () => {
        const el = document.elementFromPoint(x, aimY())?.closest<HTMLElement>("[data-meal-drop]");
        const raw = el?.dataset.mealDrop;
        if (raw) {
          const i = raw.indexOf("|");
          over = { date: raw.slice(0, i), mealType: raw.slice(i + 1) };
          overOk = optsRef.current.canDrop(payload, over);
        } else {
          over = null;
          overOk = false;
        }
      };
      // Move the floating copy directly; re-render only when the cell under it changes
      // (re-rendering the whole planner on every finger move is too slow on the Pi).
      const publish = () => {
        const g = ghostRef.current;
        if (g) {
          g.style.left = `${x}px`;
          g.style.top = `${aimY()}px`;
        }
        const key = `${over ? dropAttr(over.date, over.mealType) : ""}/${overOk}`;
        if (key !== published || !g) {
          published = key;
          setDrag({ payload, label, x, y, over, overOk });
        }
      };

      const autoScroll = () => {
        if (!active || finished) return;
        let moved = false;
        const ay = aimY();
        const el = optsRef.current.scrollRef?.current;
        if (el && el.clientWidth > 0) {
          const r = el.getBoundingClientRect();
          if (ay >= r.top && ay <= r.bottom) {
            const step = edgeStep(r.left + EDGE_PX - x) ? -edgeStep(r.left + EDGE_PX - x) : edgeStep(x - (r.right - EDGE_PX));
            if (step) {
              el.scrollLeft += step;
              moved = true;
            }
          }
        }
        if (vScroller) {
          const isDoc = vScroller === document.scrollingElement || vScroller === document.documentElement;
          const r = isDoc ? { top: 0, bottom: window.innerHeight } : vScroller.getBoundingClientRect();
          const top = Math.max(0, r.top);
          const bottom = Math.min(window.innerHeight, r.bottom);
          const up = edgeStep(top + EDGE_PX - ay);
          const step = up ? -up : edgeStep(ay - (bottom - EDGE_PX));
          if (step) {
            const before = vScroller.scrollTop;
            vScroller.scrollTop += step;
            if (vScroller.scrollTop !== before) moved = true;
          }
        }
        if (moved) {
          hitTest();
          publish();
        }
        raf = requestAnimationFrame(autoScroll);
      };

      const activate = () => {
        if (finished) return;
        active = true;
        hitTest();
        publish();
        raf = requestAnimationFrame(autoScroll);
      };

      const swallowNextClick = () => {
        const kill = (e: Event) => {
          e.preventDefault();
          e.stopPropagation();
        };
        window.addEventListener("click", kill, { capture: true, once: true });
        window.setTimeout(() => window.removeEventListener("click", kill, { capture: true }), 700);
      };

      const finish = (drop: boolean) => {
        if (finished) return;
        finished = true;
        window.clearTimeout(holdTimer);
        cancelAnimationFrame(raf);
        remove();
        if (active) {
          swallowNextClick();
          setDrag(null);
          if (drop && over && overOk) optsRef.current.onDrop(payload, over);
        }
        cleanupRef.current = null;
      };

      const move = (cx: number, cy: number, e: Event) => {
        if (!active) {
          const slop = kind === "touch" ? TOUCH_SLOP_PX : MOUSE_SLOP_PX;
          if (Math.hypot(cx - startX, cy - startY) > slop) {
            if (kind === "touch") finish(false); // a swipe: let the browser scroll
            else {
              x = cx;
              y = cy;
              activate();
            }
          }
          return;
        }
        if (e.cancelable) e.preventDefault();
        x = cx;
        y = cy;
        hitTest();
        publish();
      };

      const onTouchMove = (e: TouchEvent) => {
        const t = e.touches[0];
        if (t) move(t.clientX, t.clientY, e);
      };
      const onTouchEnd = (e: TouchEvent) => {
        lastTouchAt.current = Date.now();
        if (active && e.cancelable) e.preventDefault();
        finish(true);
      };
      // WebKitGTK may cancel a long touch and continue it as emulated mouse events,
      // so once a drag is active a cancel does not end it: mouse moves/up carry on.
      const onTouchCancel = () => {
        if (!active) finish(false);
      };
      const onMouseMove = (e: MouseEvent) => move(e.clientX, e.clientY, e);
      const onMouseUp = () => finish(true);
      const onKey = (e: KeyboardEvent) => {
        if (e.key === "Escape") finish(false);
      };
      const onContextMenu = (e: Event) => {
        if (active || kind === "touch") e.preventDefault();
      };

      const opts: AddEventListenerOptions = { passive: false };
      window.addEventListener("touchmove", onTouchMove, opts);
      window.addEventListener("touchend", onTouchEnd, opts);
      window.addEventListener("touchcancel", onTouchCancel);
      window.addEventListener("mousemove", onMouseMove);
      window.addEventListener("mouseup", onMouseUp);
      window.addEventListener("keydown", onKey);
      window.addEventListener("contextmenu", onContextMenu);
      function remove() {
        window.removeEventListener("touchmove", onTouchMove, opts);
        window.removeEventListener("touchend", onTouchEnd, opts);
        window.removeEventListener("touchcancel", onTouchCancel);
        window.removeEventListener("mousemove", onMouseMove);
        window.removeEventListener("mouseup", onMouseUp);
        window.removeEventListener("keydown", onKey);
        window.removeEventListener("contextmenu", onContextMenu);
      }

      if (kind === "touch") holdTimer = window.setTimeout(activate, HOLD_MS);
      cleanupRef.current = () => finish(false);
    },
    []
  );

  /** Spread onto anything that can be dragged. */
  const dragSource = useCallback(
    (payload: P, label: ReactNode) => ({
      onTouchStart: (e: ReactTouchEvent) => {
        if (e.touches.length !== 1) return;
        lastTouchAt.current = Date.now();
        const t = e.touches[0];
        begin("touch", t.clientX, t.clientY, payload, label, e.currentTarget as HTMLElement);
      },
      onMouseDown: (e: ReactMouseEvent) => {
        if (e.button !== 0) return;
        if (Date.now() - lastTouchAt.current < 1500) return; // emulated mouse from a touch
        begin("mouse", e.clientX, e.clientY, payload, label, e.currentTarget as HTMLElement);
      },
      style: { WebkitTouchCallout: "none", WebkitUserSelect: "none", userSelect: "none" } as CSSProperties,
      draggable: false,
    }),
    [begin]
  );

  /** "ok" when a drag hovers this cell and may drop there, "blocked" when it may not. */
  const overState = (date: string, mealType: string): "ok" | "blocked" | null => {
    if (!drag?.over || drag.over.date !== date || drag.over.mealType !== mealType) return null;
    return drag.overOk ? "ok" : "blocked";
  };

  const ghost = drag ? (
    <div
      ref={ghostRef}
      className="fixed z-[60] pointer-events-none -translate-x-1/2 -translate-y-1/2 rounded-xl border-2 border-skydark-accent bg-white shadow-skydark-modal px-3 py-2 text-sm font-medium text-skydark-text max-w-[12rem] flex items-center gap-2 opacity-95"
      style={{ left: drag.x, top: drag.y - GHOST_LIFT_PX }}
    >
      {drag.label}
    </div>
  ) : null;

  return { dragSource, overState, ghost, dragging: drag?.payload ?? null };
}
