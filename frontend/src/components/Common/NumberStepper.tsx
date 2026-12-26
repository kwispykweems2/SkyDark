import { useEffect, useRef } from "react";

/**
 * Touch-friendly replacement for <input type="number">: big − and + buttons around the
 * current value, no typing and no tiny native spinner. Press and hold a button to keep
 * stepping (it speeds up after a moment), so wide ranges like 1–120 are quick to cross.
 * Keyboard: arrow keys, Home/End and Page Up/Down work on the value.
 *
 * A tap is exactly one step, and it is the button's click that makes it (so mouse, touch,
 * keyboard and assistive tech all behave the same). Pointer events are used only to notice
 * a long press and repeat; once a press has turned into a hold, the click that follows the
 * release is swallowed so it doesn't add one more step.
 */

/** A press must last this long before it counts as a hold rather than a (possibly slow) tap. */
const HOLD_DELAY_MS = 500;
/** Two clicks on the buttons closer together than this are one tap that was reported twice. */
const DUPLICATE_CLICK_MS = 60;
const REPEAT_MS = 90;
/** After this many repeats the step is multiplied, to cross long ranges quickly. */
const ACCELERATE_AFTER = 18;
const ACCELERATION = 5;

interface NumberStepperProps {
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step?: number;
  /** Shown after the number, e.g. "min" or "ms". */
  unit?: string;
  /** Names the control, e.g. "Inactivity timeout". */
  "aria-label": string;
  disabled?: boolean;
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

function MinusIcon() {
  return (
    <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden>
      <path d="M5 12h14" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden>
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

const BUTTON_CLASS =
  "flex items-center justify-center w-12 min-h-[48px] text-skydark-text select-none touch-manipulation hover:bg-gray-50 active:bg-gray-100 transition-colors disabled:opacity-30 disabled:hover:bg-transparent disabled:cursor-not-allowed";

export default function NumberStepper({
  value,
  onChange,
  min,
  max,
  step = 1,
  unit,
  "aria-label": ariaLabel,
  disabled = false,
}: NumberStepperProps) {
  // Held-down stepping runs on timers, so it reads the latest value and callback from refs.
  const valueRef = useRef(value);
  const onChangeRef = useRef(onChange);
  valueRef.current = value;
  onChangeRef.current = onChange;

  const holdTimer = useRef<number | undefined>(undefined);
  const repeatTimer = useRef<number | undefined>(undefined);
  /** The current press has turned into a hold, so its closing click must not step. */
  const heldRef = useRef(false);
  const lastClickAt = useRef(0);
  const forgetHoldTimer = useRef<number | undefined>(undefined);

  const stop = () => {
    window.clearTimeout(holdTimer.current);
    window.clearInterval(repeatTimer.current);
    holdTimer.current = undefined;
    repeatTimer.current = undefined;
  };
  useEffect(
    () => () => {
      stop();
      window.clearTimeout(forgetHoldTimer.current);
    },
    []
  );

  /**
   * The press ended. Touch screens report pointerleave right after pointerup and before the
   * click, so "this was a hold" is forgotten a moment later rather than here, leaving the
   * click time to arrive and be swallowed.
   */
  const release = () => {
    stop();
    window.clearTimeout(forgetHoldTimer.current);
    forgetHoldTimer.current = window.setTimeout(() => {
      heldRef.current = false;
    }, 300);
  };

  /** Move by `amount` (clamped). Returns false when already at the limit. */
  const move = (amount: number) => {
    const next = clamp(valueRef.current + amount, min, max);
    if (next === valueRef.current) return false;
    valueRef.current = next;
    onChangeRef.current(next);
    return true;
  };

  const startHold = (direction: 1 | -1) => {
    stop();
    heldRef.current = false;
    holdTimer.current = window.setTimeout(() => {
      // Still pressed after the delay: this is a hold. The press has not stepped yet (a tap
      // steps on its click), so step now, then repeat.
      heldRef.current = true;
      if (!move(direction * step)) {
        stop();
        return;
      }
      let repeats = 0;
      repeatTimer.current = window.setInterval(() => {
        repeats += 1;
        const factor = repeats > ACCELERATE_AFTER ? ACCELERATION : 1;
        if (!move(direction * step * factor)) stop();
      }, REPEAT_MS);
    }, HOLD_DELAY_MS);
  };

  const buttonProps = (direction: 1 | -1) => ({
    type: "button" as const,
    className: BUTTON_CLASS,
    disabled: disabled || (direction === 1 ? value >= max : value <= min),
    onPointerDown: (e: React.PointerEvent) => {
      if (disabled || e.button > 0) return;
      startHold(direction);
    },
    onPointerUp: release,
    onPointerLeave: release,
    onPointerCancel: release,
    onBlur: () => {
      stop();
      heldRef.current = false;
    },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    onClick: () => {
      if (disabled) return;
      if (heldRef.current) {
        // The release of a hold; the hold already stepped.
        heldRef.current = false;
        return;
      }
      const now = Date.now();
      if (now - lastClickAt.current < DUPLICATE_CLICK_MS) return;
      lastClickAt.current = now;
      move(direction * step);
    },
  });

  const onKeyDown = (e: React.KeyboardEvent) => {
    const keys: Record<string, () => boolean> = {
      ArrowUp: () => move(step),
      ArrowRight: () => move(step),
      ArrowDown: () => move(-step),
      ArrowLeft: () => move(-step),
      PageUp: () => move(step * 10),
      PageDown: () => move(-step * 10),
      Home: () => move(min - valueRef.current),
      End: () => move(max - valueRef.current),
    };
    const action = keys[e.key];
    if (!action || disabled) return;
    e.preventDefault();
    action();
  };

  return (
    <div
      className={`inline-flex items-stretch rounded-xl border border-gray-200 bg-white overflow-hidden ${disabled ? "opacity-60" : ""}`}
    >
      <button aria-label={`Decrease ${ariaLabel}`} {...buttonProps(-1)}>
        <MinusIcon />
      </button>
      <div
        role="spinbutton"
        tabIndex={disabled ? -1 : 0}
        aria-label={ariaLabel}
        aria-valuenow={value}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuetext={unit ? `${value} ${unit}` : undefined}
        aria-disabled={disabled || undefined}
        onKeyDown={onKeyDown}
        className="flex items-baseline justify-center gap-1.5 min-w-[5.5rem] px-3 self-center py-2.5 border-x border-gray-200 text-skydark-text focus-visible:outline-none focus-visible:bg-skydark-accent-bg"
      >
        <span className="text-lg font-semibold tabular-nums">{value}</span>
        {unit && <span className="text-sm text-skydark-text-secondary">{unit}</span>}
      </div>
      <button aria-label={`Increase ${ariaLabel}`} {...buttonProps(1)}>
        <PlusIcon />
      </button>
    </div>
  );
}
