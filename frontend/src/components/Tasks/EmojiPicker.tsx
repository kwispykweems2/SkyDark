import { useEffect, useState } from "react";

type Group = [string, [string, string][]];

const STORAGE_KEY = "skydark_recent_emojis";
const MAX_RECENT = 24;
// Fills the recent row until this device has its own history.
const STARTERS = ["🚽", "🛏️", "🧸", "👕", "🧹", "🍽️", "🪥", "🛁", "🧺", "🎒", "📚", "🐕", "🗑️", "🪴", "💊", "⭐"];
// Extra search words for chores whose official emoji names differ.
const ALIASES: Record<string, string> = {
  "🧸": "toys", "👕": "clothes laundry dress", "👚": "clothes", "🧺": "laundry clothes hamper",
  "🛏️": "bed make", "🚽": "toilet bathroom", "🪥": "teeth brush", "🛁": "bath",
  "🧹": "sweep clean", "🧽": "clean wash dishes", "🗑️": "trash rubbish garbage", "🐕": "dog walk feed",
  "📚": "homework read", "🪴": "plants water",
};

function loadRecent(): string[] {
  let saved: string[] = [];
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    if (Array.isArray(parsed)) saved = parsed.filter((e): e is string => typeof e === "string");
  } catch { /* storage unavailable */ }
  return [...new Set([...saved, ...STARTERS])].slice(0, MAX_RECENT);
}

function remember(emoji: string) {
  try {
    const next = [emoji, ...loadRecent().filter((e) => e !== emoji)].slice(0, MAX_RECENT);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch { /* storage unavailable */ }
}

interface Props {
  value: string;
  onChange: (emoji: string) => void;
}

export default function EmojiPicker({ value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [recent, setRecent] = useState<string[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [failed, setFailed] = useState(false);

  // The full list is loaded only when the picker is first opened.
  useEffect(() => {
    if (!open || groups.length) return;
    import("./emojis.json")
      .then((m) => setGroups(m.default as unknown as Group[]))
      .catch(() => setFailed(true));
  }, [open, groups.length]);

  const toggle = () => {
    if (!open) {
      setRecent(loadRecent());
      setQuery("");
    }
    setOpen(!open);
  };

  const pick = (emoji: string) => {
    remember(emoji);
    onChange(emoji);
    setOpen(false);
  };

  const q = query.trim().toLowerCase();
  const matches = q
    ? groups.flatMap((g) => g[1]).filter(([e, name]) => `${name} ${ALIASES[e] ?? ""}`.toLowerCase().includes(q))
    : [];

  const section = (title: string, items: [string, string][]) => (
    <section key={title} style={{ contentVisibility: "auto", containIntrinsicSize: `auto ${Math.ceil(items.length / 7) * 44 + 28}px` }}>
      <h4 className="text-xs font-medium text-skydark-text-secondary py-1">{title}</h4>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))]">
        {items.map(([e, name]) => (
          <button
            key={e}
            type="button"
            onClick={() => pick(e)}
            title={name}
            aria-label={name}
            aria-pressed={value === e}
            className={`h-11 rounded-lg text-2xl ${value === e ? "bg-skydark-accent-bg ring-2 ring-inset ring-skydark-accent" : "hover:bg-gray-100"}`}
          >
            {e}
          </button>
        ))}
      </div>
    </section>
  );

  const names = new Map(groups.flatMap((g) => g[1]));

  return (
    <div>
      <div className="flex gap-2">
        <button type="button" onClick={toggle} aria-expanded={open} className="input-skydark flex items-center gap-3 text-left">
          <span className="text-2xl">{value || "🙂"}</span>
          <span className="text-sm">{open ? "Close" : value ? "Change emoji" : "Choose emoji"}</span>
        </button>
        {value && (
          <button type="button" onClick={() => onChange("")} className="btn-chip bg-gray-100 text-skydark-text-secondary">
            Remove
          </button>
        )}
      </div>
      {open && (
        <div className="mt-2 border border-gray-200 rounded-xl p-2">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
            placeholder="Search emojis"
            aria-label="Search emojis"
            className="input-skydark mb-2"
          />
          <div className="h-72 overflow-y-auto overscroll-contain">
            {/* Always slightly scrollable: overscroll containment has no effect otherwise. */}
            <div className="min-h-[calc(100%+1px)]">
            {failed && <p className="text-sm py-2">The full list didn’t load. Reload the page to try again.</p>}
            {q ? (
              matches.length ? section("Results", matches) : groups.length > 0 && <p className="text-sm py-2">No emojis match “{query}”.</p>
            ) : (
              <>
                {section("Recently used", recent.map((e) => [e, names.get(e) ?? e]))}
                {groups.map(([title, items]) => section(title, items))}
              </>
            )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
