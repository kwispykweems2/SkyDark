import { useState } from "react";
import { createPortal } from "react-dom";
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isBefore,
  isSameDay,
  isSameMonth,
  isToday,
  isValid,
  parse,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import Modal from "./Modal";
import ChevronIcon from "./ChevronIcon";

/**
 * Touch-friendly replacements for <input type="date"> / <input type="time">.
 * Each field is a large button showing the current value; tapping it opens a dialog
 * with big tap targets: a month grid for dates, hour/minute grids for times.
 *
 * Values use the same string formats as the native inputs: "yyyy-MM-dd" and "HH:mm".
 */

const YMD = "yyyy-MM-dd";
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const HOURS_12 = Array.from({ length: 12 }, (_, i) => i + 1);
const MINUTES = Array.from({ length: 12 }, (_, i) => i * 5);

const FIELD_CLASS =
  "flex items-center justify-between gap-2 min-h-[48px] px-3 rounded-xl border border-gray-200 bg-white text-left text-skydark-text hover:bg-gray-50 active:bg-gray-100 transition-colors";

const pad = (n: number) => String(n).padStart(2, "0");

export function parseYmd(value: string): Date | null {
  const d = parse(value.slice(0, 10), YMD, new Date());
  return isValid(d) ? d : null;
}

/** Parses "HH:mm" (extra seconds are ignored). */
export function parseHm(value: string): { hour: number; minute: number } | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(value);
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (hour > 23 || minute > 59) return null;
  return { hour, minute };
}

function CalendarIcon() {
  return (
    <svg className="w-5 h-5 shrink-0 text-skydark-text-secondary" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M16 3v4M8 3v4M3 10h18" />
    </svg>
  );
}

function ClockIcon() {
  return (
    <svg className="w-5 h-5 shrink-0 text-skydark-text-secondary" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

/* ---------------------------------------------------------------- date */

interface DateFieldProps {
  /** Names the field and its dialog, e.g. "Start date". */
  label: string;
  /** "yyyy-MM-dd" (a longer ISO string is accepted; only the date part is used). */
  value: string;
  onChange: (ymd: string) => void;
  /** Earliest selectable day, "yyyy-MM-dd". */
  min?: string;
  className?: string;
}

export function DateField({ label, value, onChange, min, className = "" }: DateFieldProps) {
  const [open, setOpen] = useState(false);
  const date = parseYmd(value);
  const text = date ? format(date, "EEE, MMM d, yyyy") : "Select date";
  return (
    <>
      <button
        type="button"
        className={`${FIELD_CLASS} ${className}`}
        aria-haspopup="dialog"
        aria-label={`${label}: ${text}`}
        onClick={() => setOpen(true)}
      >
        <span className="truncate">{text}</span>
        <CalendarIcon />
      </button>
      {/* Portaled so the dialog isn't trapped inside the (transformed) side panel. */}
      {createPortal(
        <Modal open={open} onClose={() => setOpen(false)} title={label} variant="center" layer="top">
          <DatePicker
            value={value}
            min={min}
            onPick={(v) => {
              onChange(v);
              setOpen(false);
            }}
          />
        </Modal>,
        document.body
      )}
    </>
  );
}

function DatePicker({ value, min, onPick }: { value: string; min?: string; onPick: (ymd: string) => void }) {
  const selected = parseYmd(value);
  const minDate = min ? parseYmd(min) : null;
  const [month, setMonth] = useState(() => startOfMonth(selected ?? new Date()));
  const days = eachDayOfInterval({ start: startOfWeek(month), end: endOfWeek(endOfMonth(month)) });
  const todayBlocked = !!minDate && isBefore(new Date(), minDate) && !isSameDay(new Date(), minDate);

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <button type="button" className="btn-icon w-12 h-12" aria-label="Previous month" onClick={() => setMonth((m) => addMonths(m, -1))}>
          <ChevronIcon direction="left" />
        </button>
        <div className="text-lg font-semibold text-skydark-text" aria-live="polite">
          {format(month, "MMMM yyyy")}
        </div>
        <button type="button" className="btn-icon w-12 h-12" aria-label="Next month" onClick={() => setMonth((m) => addMonths(m, 1))}>
          <ChevronIcon direction="right" />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 mb-1 text-center text-xs font-semibold text-skydark-text-secondary" aria-hidden>
        {WEEKDAYS.map((w) => (
          <div key={w} className="py-1">{w}</div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {days.map((d) => {
          const disabled = !!minDate && isBefore(d, minDate) && !isSameDay(d, minDate);
          const isSelected = !!selected && isSameDay(d, selected);
          const tone = isSelected
            ? "bg-skydark-accent text-white"
            : disabled
              ? "text-gray-300 cursor-not-allowed"
              : isToday(d)
                ? "bg-red-100 text-red-700 active:bg-red-200"
                : `${isSameMonth(d, month) ? "text-skydark-text" : "text-gray-400"} hover:bg-gray-100 active:bg-gray-200`;
          return (
            <button
              key={d.toISOString()}
              type="button"
              disabled={disabled}
              aria-pressed={isSelected}
              aria-label={format(d, "EEEE, MMMM d, yyyy")}
              onClick={() => onPick(format(d, YMD))}
              className={`h-12 rounded-full text-base font-medium transition-colors ${tone}`}
            >
              {format(d, "d")}
            </button>
          );
        })}
      </div>
      <div className="flex justify-start mt-3">
        <button type="button" className="btn-ghost" disabled={todayBlocked} onClick={() => onPick(format(new Date(), YMD))}>
          Today
        </button>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- time */

interface TimeFieldProps {
  /** Names the field and its dialog, e.g. "Start time". */
  label: string;
  /** "HH:mm" (24-hour). */
  value: string;
  onChange: (hm: string) => void;
  className?: string;
}

export function TimeField({ label, value, onChange, className = "" }: TimeFieldProps) {
  const [open, setOpen] = useState(false);
  const hm = parseHm(value);
  const text = hm ? format(new Date(2000, 0, 1, hm.hour, hm.minute), "h:mm a") : "Select time";
  return (
    <>
      <button
        type="button"
        className={`${FIELD_CLASS} ${className}`}
        aria-haspopup="dialog"
        aria-label={`${label}: ${text}`}
        onClick={() => setOpen(true)}
      >
        <span className="truncate">{text}</span>
        <ClockIcon />
      </button>
      {createPortal(
        <Modal open={open} onClose={() => setOpen(false)} title={label} variant="center" layer="top">
          <TimePicker
            value={value}
            onCancel={() => setOpen(false)}
            onPick={(v) => {
              onChange(v);
              setOpen(false);
            }}
          />
        </Modal>,
        document.body
      )}
    </>
  );
}

function TimePicker({ value, onPick, onCancel }: { value: string; onPick: (hm: string) => void; onCancel: () => void }) {
  const initial = parseHm(value) ?? { hour: 9, minute: 0 };
  const [hour12, setHour12] = useState(initial.hour % 12 === 0 ? 12 : initial.hour % 12);
  const [minute, setMinute] = useState(initial.minute);
  const [pm, setPm] = useState(initial.hour >= 12);

  const choice = (active: boolean) =>
    `h-12 rounded-xl text-base font-medium transition-colors ${
      active ? "bg-skydark-accent text-white" : "bg-gray-50 text-skydark-text hover:bg-gray-100 active:bg-gray-200"
    }`;

  return (
    <div>
      <div className="flex items-center justify-between gap-3 mb-4">
        <div className="text-4xl font-semibold text-skydark-text tabular-nums" aria-live="polite">
          {hour12}:{pad(minute)}
        </div>
        <div className="flex rounded-xl bg-gray-100 p-1 gap-1" role="group" aria-label="AM or PM">
          {(["AM", "PM"] as const).map((half) => {
            const active = (half === "PM") === pm;
            return (
              <button
                key={half}
                type="button"
                aria-pressed={active}
                onClick={() => setPm(half === "PM")}
                className={`min-w-[4.5rem] h-12 rounded-lg text-base font-semibold transition-colors ${
                  active ? "bg-white shadow-skydark text-skydark-accent" : "text-skydark-text-secondary"
                }`}
              >
                {half}
              </button>
            );
          })}
        </div>
      </div>

      <p className="text-sm font-medium text-skydark-text-secondary mb-2">Hour</p>
      <div className="grid grid-cols-6 gap-1.5 mb-4">
        {HOURS_12.map((h) => (
          <button key={h} type="button" aria-label={`Hour ${h}`} aria-pressed={h === hour12} onClick={() => setHour12(h)} className={choice(h === hour12)}>
            {h}
          </button>
        ))}
      </div>

      <p className="text-sm font-medium text-skydark-text-secondary mb-2">Minute</p>
      <div className="grid grid-cols-6 gap-1.5">
        {MINUTES.map((m) => (
          <button key={m} type="button" aria-label={`Minute ${pad(m)}`} aria-pressed={m === minute} onClick={() => setMinute(m)} className={choice(m === minute)}>
            {pad(m)}
          </button>
        ))}
      </div>

      <div className="flex gap-3 justify-end mt-5">
        <button type="button" className="btn-secondary" onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className="btn-primary"
          onClick={() => onPick(`${pad((hour12 % 12) + (pm ? 12 : 0))}:${pad(minute)}`)}
        >
          Done
        </button>
      </div>
    </div>
  );
}
