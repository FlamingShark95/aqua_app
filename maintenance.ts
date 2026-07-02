// Tank maintenance & tracking — pure logic module. Like rules.ts, this file has
// NO React / AsyncStorage / Expo imports, so it loads under plain Node for tests
// (maintenance.test.mjs) and never pulls the app runtime into the test build.
//
// Persistence (AsyncStorage) and id generation live in MaintenanceContext.tsx,
// the same way TankContext owns its own storage. Everything here is either a
// type, a piece of static metadata, or a pure function of its arguments.
//
// Units: values are stored canonical (temperature in °C; NH₃/NO₂/NO₃/TDS in ppm;
// GH/KH in °dH). Conversion to the user's system happens only at the UI edge via
// units.ts — the same canonical-units rule the rest of the app follows.

// --- Domain types ------------------------------------------------------------

// The measurable water parameters, in canonical units. Every field is optional:
// a single log entry may record only the values you tested that day.
export type ParameterKey =
  | "tempC"
  | "ph"
  | "ammonia"
  | "nitrite"
  | "nitrate"
  | "gh"
  | "kh"
  | "tds";

// One dated water-test entry for a tank. `at` is epoch ms.
export type Reading = {
  id: string;
  at: number;
  tempC?: number;
  ph?: number;
  ammonia?: number;
  nitrite?: number;
  nitrate?: number;
  gh?: number;
  kh?: number;
  tds?: number;
  note?: string;
};

// A recurring maintenance task for a tank. `kind: "dose"` is a task that also
// carries a dose amount and may draw down a supply when completed.
export type MaintenanceTask = {
  id: string;
  name: string;
  intervalDays: number;
  lastDoneAt: number | null; // null = never done → due now
  enabled: boolean;
  kind: "task" | "dose";
  doseAmount?: string; // freeform, e.g. "5 mL" (dose tasks only)
  supplyId?: string; // links to a Supply consumed on completion (optional)
};

// A freeform dated journal note for a tank. `taskId` is set when the entry was
// auto-created by completing a task, so the UI can mark it as such.
export type JournalEntry = {
  id: string;
  at: number;
  text: string;
  taskId?: string;
};

// A consumable in the (global) inventory — test kit, water conditioner, food.
// Quantity/unit are freeform; `lowThreshold` drives the low-stock warning.
export type Supply = {
  id: string;
  name: string;
  quantity: number;
  unit: string;
  lowThreshold?: number;
};

export type TankMaintenance = {
  readings: Reading[];
  tasks: MaintenanceTask[];
  journal: JournalEntry[];
};

// The whole persisted blob: per-tank maintenance keyed by tank id, plus one
// shared (global) supply inventory.
export type MaintenanceStore = {
  byTank: Record<string, TankMaintenance>;
  supplies: Supply[];
};

export const EMPTY_TANK_MAINTENANCE: TankMaintenance = {
  readings: [],
  tasks: [],
  journal: [],
};

export const EMPTY_STORE: MaintenanceStore = { byTank: {}, supplies: [] };

// --- Parameter metadata ------------------------------------------------------

export type ParameterMeta = {
  key: ParameterKey;
  label: string;
  // Short unit label. tempC is special-cased in the UI (°C/°F via units.ts);
  // the others are unit-agnostic numbers shown with this suffix.
  unit: string;
  decimals: number;
  // The healthy range for a typical community tank, in canonical units. Used to
  // colour readings and draw an ideal band on the trend chart. `min`/`max` may
  // be null for an open-ended bound (e.g. ammonia has no lower bound below 0).
  ideal: { min: number | null; max: number | null };
};

// The "extended set": nitrogen cycle + the values planted / shrimp keepers watch.
// tempC first (most-logged), then the test-kit order most hobbyists use.
export const PARAMETERS: ParameterMeta[] = [
  { key: "tempC", label: "Temperature", unit: "°C", decimals: 1, ideal: { min: 22, max: 28 } },
  { key: "ph", label: "pH", unit: "", decimals: 1, ideal: { min: 6.5, max: 7.8 } },
  { key: "ammonia", label: "Ammonia", unit: "ppm", decimals: 2, ideal: { min: 0, max: 0 } },
  { key: "nitrite", label: "Nitrite", unit: "ppm", decimals: 2, ideal: { min: 0, max: 0 } },
  { key: "nitrate", label: "Nitrate", unit: "ppm", decimals: 0, ideal: { min: 0, max: 40 } },
  { key: "gh", label: "GH", unit: "°dH", decimals: 0, ideal: { min: 4, max: 12 } },
  { key: "kh", label: "KH", unit: "°dH", decimals: 0, ideal: { min: 3, max: 10 } },
  { key: "tds", label: "TDS", unit: "ppm", decimals: 0, ideal: { min: 100, max: 400 } },
];

export const PARAMETER_BY_KEY: Record<ParameterKey, ParameterMeta> =
  PARAMETERS.reduce((acc, p) => {
    acc[p.key] = p;
    return acc;
  }, {} as Record<ParameterKey, ParameterMeta>);

// Preset recurring tasks a user can enable with one tap. Intervals in days.
// `lastDoneAt`/`id`/`enabled` are filled in when the task is actually created.
export type TaskPreset = {
  name: string;
  intervalDays: number;
  kind: "task" | "dose";
};

export const PRESET_TASKS: TaskPreset[] = [
  { name: "Water change", intervalDays: 7, kind: "task" },
  { name: "Test water", intervalDays: 7, kind: "task" },
  { name: "Clean filter", intervalDays: 30, kind: "task" },
  { name: "Trim / clean glass", intervalDays: 14, kind: "task" },
  { name: "Dose fertilizer", intervalDays: 7, kind: "dose" },
];

// --- Pure helpers (unit-tested) ----------------------------------------------

export const MS_PER_DAY = 24 * 60 * 60 * 1000;

export type TaskUrgency = "overdue" | "due" | "upcoming";

export type TaskStatus = {
  urgency: TaskUrgency;
  // Whole days until due (negative = overdue by that many days, 0 = due today).
  daysUntilDue: number;
  dueAt: number | null; // epoch ms when it next comes due; null if never done
};

// Compute a task's due status relative to `now` (injected so tests are
// deterministic — no Date.now() in here). A never-done task is due now.
export function taskStatus(task: MaintenanceTask, now: number): TaskStatus {
  if (task.lastDoneAt == null) {
    return { urgency: "due", daysUntilDue: 0, dueAt: null };
  }
  const dueAt = task.lastDoneAt + task.intervalDays * MS_PER_DAY;
  const msLeft = dueAt - now;
  // Round toward zero in whole days so "due today" reads as 0, not -0.4 → 0.
  const daysUntilDue =
    msLeft >= 0 ? Math.floor(msLeft / MS_PER_DAY) : -Math.floor(-msLeft / MS_PER_DAY);
  const urgency: TaskUrgency =
    msLeft < 0 ? "overdue" : daysUntilDue === 0 ? "due" : "upcoming";
  return { urgency, daysUntilDue, dueAt };
}

// Order tasks the way the "needs attention" list wants them: most overdue first,
// then soonest-due. Stable for equal due times. Does not mutate the input.
export function sortByUrgency(tasks: MaintenanceTask[], now: number): MaintenanceTask[] {
  return [...tasks].sort((a, b) => {
    const sa = taskStatus(a, now);
    const sb = taskStatus(b, now);
    const da = sa.dueAt ?? -Infinity; // never-done (due now) sorts to the very top
    const db = sb.dueAt ?? -Infinity;
    return da - db;
  });
}

export type RangeStatus = "good" | "warn" | "bad";

// Classify a reading value against its parameter's ideal range. Values inside
// the band are "good"; just outside is "warn"; well outside is "bad". For the
// zero-target toxins (ammonia/nitrite, ideal max 0) any positive value is bad.
export function rangeStatus(key: ParameterKey, value: number): RangeStatus {
  const meta = PARAMETER_BY_KEY[key];
  if (!meta) return "good";
  const { min, max } = meta.ideal;

  // Zero-tolerance parameters: 0 is good, anything above is bad.
  if (min === 0 && max === 0) return value <= 0 ? "good" : "bad";

  const below = min != null && value < min;
  const above = max != null && value > max;
  if (!below && !above) return "good";

  // How far outside the band, relative to the band width, decides warn vs bad.
  // A 15% overshoot is still "warn"; beyond that is "bad".
  const span = (max ?? min ?? 0) - (min ?? max ?? 0) || 1;
  const overshoot = below
    ? (min as number) - value
    : value - (max as number);
  return overshoot <= span * 0.15 ? "warn" : "bad";
}

// A reading's value for one parameter, paired with when it was taken. Sorted
// oldest→newest, which is what the chart and "latest" lookups expect.
export type SeriesPoint = { at: number; value: number };

// Pull one parameter's non-empty values out of a tank's readings, oldest first.
export function parameterSeries(readings: Reading[], key: ParameterKey): SeriesPoint[] {
  return readings
    .filter((r) => typeof r[key] === "number")
    .map((r) => ({ at: r.at, value: r[key] as number }))
    .sort((a, b) => a.at - b.at);
}

// The most recent value for a parameter, or null if never recorded.
export function latestValue(readings: Reading[], key: ParameterKey): number | null {
  const series = parameterSeries(readings, key);
  return series.length ? series[series.length - 1].value : null;
}

export type NormalizedPoint = { x: number; y: number; value: number; at: number };

// Map a series to unit-square coordinates for the chart: x in [0,1] by index
// (evenly spaced), y in [0,1] by value where 0 = series min, 1 = series max.
// A flat series (all equal, or a single point) pins y to the middle (0.5) so it
// renders as a centered line rather than collapsing to the floor. `padFrac`
// leaves headroom above/below so dots don't touch the chart edges.
export function normalizeSeries(series: SeriesPoint[], padFrac = 0.1): NormalizedPoint[] {
  if (series.length === 0) return [];
  const values = series.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min;
  return series.map((p, i) => {
    const x = series.length === 1 ? 0.5 : i / (series.length - 1);
    let y: number;
    if (range === 0) {
      y = 0.5;
    } else {
      const t = (p.value - min) / range; // 0..1 low→high
      y = padFrac + t * (1 - 2 * padFrac);
    }
    return { x, y, value: p.value, at: p.at };
  });
}

// Whether a supply is at or below its low-stock threshold (and has one set).
export function isSupplyLow(supply: Supply): boolean {
  return supply.lowThreshold != null && supply.quantity <= supply.lowThreshold;
}

// --- Display helpers (pure; shared by the Care tab and the tank screen) -------

// A short human label for a task's due status, e.g. "Overdue 3d" / "Due now" /
// "in 5d". Pure function of the status (which itself took `now` as input).
export function dueLabel(status: TaskStatus): string {
  if (status.urgency === "overdue") return `Overdue ${-status.daysUntilDue}d`;
  if (status.urgency === "due") return "Due now";
  return `in ${status.daysUntilDue}d`;
}

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

// "2 Jul" — compact date for log/journal rows. Uses local time (a maintenance
// log is inherently local to the keeper), so it is not asserted in tests.
export function formatShortDate(at: number): string {
  const d = new Date(at);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

// "14:30" — 24h local time to pair with formatShortDate.
export function formatClock(at: number): string {
  const d = new Date(at);
  return `${String(d.getHours()).padStart(2, "0")}:${String(
    d.getMinutes()
  ).padStart(2, "0")}`;
}
