// Tests for the maintenance pure-logic helpers (maintenance.ts). Same harness as
// rules.test.mjs / units.test.mjs: plain node:test against the CJS build emitted
// to .test-dist/ (maintenance.ts is pure — no imports — so it loads under Node).
// These guard the due-date math, range classification, and chart normalization
// that the Care tab and per-tank maintenance screen depend on.
// Run with `npm test`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  taskStatus,
  sortByUrgency,
  rangeStatus,
  parameterSeries,
  latestValue,
  normalizeSeries,
  isSupplyLow,
  dueLabel,
  MS_PER_DAY,
  PARAMETERS,
  PARAMETER_BY_KEY,
  PRESET_TASKS,
} = require("./.test-dist/maintenance.js");

const NOW = 1_700_000_000_000; // fixed "now" for deterministic due-date math

function task(overrides = {}) {
  return {
    id: "t1",
    name: "Water change",
    intervalDays: 7,
    lastDoneAt: NOW,
    enabled: true,
    kind: "task",
    ...overrides,
  };
}

test("taskStatus: never-done task is due now", () => {
  const s = taskStatus(task({ lastDoneAt: null }), NOW);
  assert.equal(s.urgency, "due");
  assert.equal(s.daysUntilDue, 0);
  assert.equal(s.dueAt, null);
});

test("taskStatus: freshly done task is upcoming, full interval out", () => {
  const s = taskStatus(task({ lastDoneAt: NOW }), NOW);
  assert.equal(s.urgency, "upcoming");
  assert.equal(s.daysUntilDue, 7);
  assert.equal(s.dueAt, NOW + 7 * MS_PER_DAY);
});

test("taskStatus: exactly at the due instant is due (not overdue)", () => {
  const s = taskStatus(task({ lastDoneAt: NOW - 7 * MS_PER_DAY }), NOW);
  assert.equal(s.urgency, "due");
  assert.equal(s.daysUntilDue, 0);
});

test("taskStatus: past due is overdue with negative days", () => {
  const s = taskStatus(task({ lastDoneAt: NOW - 10 * MS_PER_DAY }), NOW);
  assert.equal(s.urgency, "overdue");
  assert.equal(s.daysUntilDue, -3);
});

test("taskStatus: within the same day before due reads as due today", () => {
  // Due in 12 hours → floor to 0 days → "due".
  const s = taskStatus(task({ lastDoneAt: NOW - 7 * MS_PER_DAY + MS_PER_DAY / 2 }), NOW);
  assert.equal(s.urgency, "due");
  assert.equal(s.daysUntilDue, 0);
});

test("sortByUrgency: never-done first, then most overdue, then soonest", () => {
  const never = task({ id: "never", lastDoneAt: null });
  const overdue = task({ id: "overdue", lastDoneAt: NOW - 30 * MS_PER_DAY });
  const soon = task({ id: "soon", lastDoneAt: NOW });
  const ordered = sortByUrgency([soon, overdue, never], NOW).map((t) => t.id);
  assert.deepEqual(ordered, ["never", "overdue", "soon"]);
});

test("sortByUrgency does not mutate its input", () => {
  const input = [task({ id: "a", lastDoneAt: NOW }), task({ id: "b", lastDoneAt: null })];
  const copy = [...input];
  sortByUrgency(input, NOW);
  assert.deepEqual(input, copy);
});

test("rangeStatus: zero-tolerance toxins (ammonia/nitrite)", () => {
  assert.equal(rangeStatus("ammonia", 0), "good");
  assert.equal(rangeStatus("ammonia", 0.25), "bad");
  assert.equal(rangeStatus("nitrite", 0), "good");
  assert.equal(rangeStatus("nitrite", 1), "bad");
});

test("rangeStatus: value inside ideal band is good", () => {
  assert.equal(rangeStatus("ph", 7.0), "good");
  assert.equal(rangeStatus("nitrate", 20), "good");
  assert.equal(rangeStatus("tempC", 25), "good");
});

test("rangeStatus: small overshoot warns, large overshoot is bad", () => {
  // pH band 6.5–7.8, span 1.3; 15% = 0.195.
  assert.equal(rangeStatus("ph", 7.9), "warn"); // 0.1 over → warn
  assert.equal(rangeStatus("ph", 8.5), "bad"); // 0.7 over → bad
  assert.equal(rangeStatus("ph", 6.4), "warn"); // 0.1 under → warn
  assert.equal(rangeStatus("ph", 5.5), "bad"); // 1.0 under → bad
});

test("parameterSeries: picks one parameter, drops blanks, sorts oldest→newest", () => {
  const readings = [
    { id: "r2", at: NOW, ph: 7.2 },
    { id: "r1", at: NOW - MS_PER_DAY, ph: 7.0 },
    { id: "r3", at: NOW + MS_PER_DAY, nitrate: 10 }, // no ph → excluded
  ];
  const series = parameterSeries(readings, "ph");
  assert.deepEqual(
    series.map((p) => p.value),
    [7.0, 7.2]
  );
});

test("latestValue: most recent non-empty value, or null", () => {
  const readings = [
    { id: "r1", at: NOW - MS_PER_DAY, nitrate: 10 },
    { id: "r2", at: NOW, nitrate: 25 },
  ];
  assert.equal(latestValue(readings, "nitrate"), 25);
  assert.equal(latestValue(readings, "ph"), null);
});

test("normalizeSeries: maps min→low and max→high within padding", () => {
  const pts = normalizeSeries(
    [
      { at: 1, value: 10 },
      { at: 2, value: 20 },
      { at: 3, value: 30 },
    ],
    0.1
  );
  assert.equal(pts.length, 3);
  assert.equal(pts[0].x, 0);
  assert.equal(pts[2].x, 1);
  assert.ok(Math.abs(pts[0].y - 0.1) < 1e-9); // min → padFrac
  assert.ok(Math.abs(pts[2].y - 0.9) < 1e-9); // max → 1 - padFrac
  assert.ok(Math.abs(pts[1].y - 0.5) < 1e-9); // mid
});

test("normalizeSeries: flat and single-point series pin to the middle", () => {
  const flat = normalizeSeries([
    { at: 1, value: 7 },
    { at: 2, value: 7 },
  ]);
  assert.ok(flat.every((p) => p.y === 0.5));
  const one = normalizeSeries([{ at: 1, value: 42 }]);
  assert.deepEqual(one, [{ x: 0.5, y: 0.5, value: 42, at: 1 }]);
  assert.deepEqual(normalizeSeries([]), []);
});

test("isSupplyLow: only true when a threshold is set and met", () => {
  assert.equal(isSupplyLow({ id: "s", name: "Prime", quantity: 2, unit: "mL", lowThreshold: 5 }), true);
  assert.equal(isSupplyLow({ id: "s", name: "Prime", quantity: 10, unit: "mL", lowThreshold: 5 }), false);
  assert.equal(isSupplyLow({ id: "s", name: "Prime", quantity: 0, unit: "mL" }), false); // no threshold
});

test("dueLabel: reads off the task status", () => {
  assert.equal(dueLabel(taskStatus(task({ lastDoneAt: null }), NOW)), "Due now");
  assert.equal(
    dueLabel(taskStatus(task({ lastDoneAt: NOW - 10 * MS_PER_DAY }), NOW)),
    "Overdue 3d"
  );
  assert.equal(
    dueLabel(taskStatus(task({ lastDoneAt: NOW }), NOW)),
    "in 7d"
  );
});

test("metadata: PARAMETERS cover the extended set and index correctly", () => {
  const keys = PARAMETERS.map((p) => p.key);
  assert.deepEqual(keys, ["tempC", "ph", "ammonia", "nitrite", "nitrate", "gh", "kh", "tds"]);
  assert.equal(PARAMETER_BY_KEY.nitrate.label, "Nitrate");
  assert.ok(PRESET_TASKS.length >= 3);
  assert.ok(PRESET_TASKS.some((t) => t.kind === "dose"));
});
