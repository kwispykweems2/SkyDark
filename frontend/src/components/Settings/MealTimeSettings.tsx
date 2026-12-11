import { useEffect, useState } from "react";
import type { Connection } from "home-assistant-js-websocket";
import Toggle from "../Common/Toggle";
import { MEAL_LABEL_MAX, MEAL_TYPES, resolveMealTimes, type MealTimeSettings as Settings, type MealType } from "../../lib/mealTimes";
import { updateConfig } from "../../lib/skyDarkApi";

interface MealTimeSettingsProps {
  conn: Connection | null;
  /** Current settings from the server. */
  settings: Settings;
  /** Called after a change is saved so the app reloads the settings. */
  onChanged: () => Promise<void> | void;
}

/** Rename each meal time and choose which ones show in the planner grid and Shopping list. */
export default function MealTimeSettings({ conn, settings, onChanged }: MealTimeSettingsProps) {
  const times = resolveMealTimes(settings);
  const [drafts, setDrafts] = useState<Record<MealType, string>>(() => labelsOf(times));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Show whatever the server has (after a save, or a change made on another display).
  const serverLabels = times.map((t) => t.label).join("|");
  useEffect(() => {
    setDrafts(labelsOf(resolveMealTimes(settings)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverLabels]);

  const visibleCount = times.filter((t) => !t.hidden).length;

  /** Save the full set of settings; reject (and show why) if the server refuses. */
  const save = async (next: Settings) => {
    if (!conn) return;
    setBusy(true);
    setError(null);
    try {
      await updateConfig(conn, { meal_times: next });
      await onChanged();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : err && typeof err === "object" && "message" in err ? String((err as { message: unknown }).message) : "Couldn't save. Please try again."
      );
      setDrafts(labelsOf(resolveMealTimes(settings)));
    } finally {
      setBusy(false);
    }
  };

  const setHidden = (key: MealType, hidden: boolean) => {
    const next: Settings = { ...settings, [key]: { ...settings[key], hidden } };
    void save(next);
  };

  const commitLabel = (key: MealType) => {
    const typed = (drafts[key] ?? "").split(/\s+/).filter(Boolean).join(" ");
    const current = times.find((t) => t.key === key)?.label ?? key;
    if (typed === current) {
      setDrafts((d) => ({ ...d, [key]: current }));
      return;
    }
    // Clearing the field goes back to the standard name.
    const label = typed || key;
    const clash = times.some((t) => t.key !== key && t.label.toLowerCase() === label.toLowerCase());
    if (clash) {
      setError("Each meal time needs a different name.");
      setDrafts((d) => ({ ...d, [key]: current }));
      return;
    }
    void save({ ...settings, [key]: { ...settings[key], label } });
  };

  return (
    <div className="py-3">
      <p className="text-xs text-skydark-text-secondary mb-3">
        Rename a meal time or hide it. Hidden meal times disappear from the planner grid and the Shopping list. Meals already planned there are kept and come back when you show the meal time again.
      </p>
      {!conn && (
        <p className="mb-3 rounded-xl bg-gray-50 border border-gray-100 px-3 py-2.5 text-sm text-skydark-text-secondary">
          These settings are stored in Home Assistant, which this panel isn't connected to right now.
        </p>
      )}
      {error && (
        <p role="alert" className="mb-3 p-3 rounded-xl bg-red-50 text-red-700 text-sm">
          {error}
        </p>
      )}
      <ul className="divide-y divide-gray-100 rounded-xl border border-gray-100">
        {MEAL_TYPES.map((key) => {
          const time = times.find((t) => t.key === key)!;
          const lastVisible = !time.hidden && visibleCount === 1;
          return (
            <li key={key} className="flex items-center gap-3 px-3 py-2">
              <input
                type="text"
                aria-label={`Name for ${key}`}
                value={drafts[key] ?? ""}
                maxLength={MEAL_LABEL_MAX}
                placeholder={key}
                disabled={!conn}
                onChange={(e) => setDrafts((d) => ({ ...d, [key]: e.target.value }))}
                onBlur={() => commitLabel(key)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                }}
                className={`input-skydark flex-1 min-w-0 ${time.hidden ? "opacity-50" : ""}`}
              />
              <span className="text-sm text-skydark-text-secondary shrink-0">{time.hidden ? "Hidden" : "Shown"}</span>
              <span title={lastVisible ? "At least one meal time must stay visible" : undefined}>
                <Toggle
                  checked={!time.hidden}
                  onChange={(show) => setHidden(key, !show)}
                  disabled={!conn || busy || lastVisible}
                  aria-label={`Show ${time.label} in the planner`}
                />
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function labelsOf(times: ReturnType<typeof resolveMealTimes>): Record<MealType, string> {
  return Object.fromEntries(times.map((t) => [t.key, t.label])) as Record<MealType, string>;
}
