interface StarRowProps {
  value: number;
  max?: number;
  /** When given, the stars are buttons that set the value. */
  onChange?: (value: number) => void;
  /** Allow tapping the selected star again to get back to none. */
  allowZero?: boolean;
  label: string;
}

export default function StarRow({ value, max = 10, onChange, allowZero, label }: StarRowProps) {
  const stars = Array.from({ length: max }, (_, i) => i + 1);
  const star = (n: number) => (
    <span aria-hidden className={n <= value ? "text-yellow-400" : "text-gray-300"}>★</span>
  );
  if (!onChange) {
    return (
      <div role="img" aria-label={`${label}: ${Math.min(value, max)} of ${max} stars`} className="flex flex-wrap text-2xl leading-none">
        {stars.map((n) => <span key={n}>{star(n)}</span>)}
      </div>
    );
  }
  return (
    <div role="group" aria-label={label} className="grid grid-cols-5 w-fit">
      {stars.map((n) => (
        <button
          key={n}
          type="button"
          onClick={() => onChange(allowZero && n === value ? 0 : n)}
          aria-label={`${n} ${n === 1 ? "star" : "stars"}`}
          aria-pressed={n === value}
          className="w-11 h-11 text-3xl"
        >
          {star(n)}
        </button>
      ))}
    </div>
  );
}
