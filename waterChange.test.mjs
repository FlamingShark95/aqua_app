// Tests for the water-change dilution math (waterChange.ts). Same harness as the
// other pure-logic suites: node:test against the CJS build in .test-dist/.
// Run with `npm test`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { resultForFraction, planForTarget, changesForTarget } = require(
  "./.test-dist/waterChange.js"
);

const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

test("resultForFraction: linear mix, clamped to [0,1]", () => {
  assert.equal(resultForFraction(40, 0, 0.5), 20); // half swap halves it
  assert.equal(resultForFraction(40, 0, 0), 40);
  assert.equal(resultForFraction(40, 0, 1), 0);
  assert.equal(resultForFraction(40, 5, 0.5), 22.5); // replacement not clean
  assert.equal(resultForFraction(40, 0, 2), 0); // over-1 clamps to full
});

test("planForTarget: 40→20 in a 100 L tank is a 50% / 50 L change", () => {
  const p = planForTarget(100, 40, 20, 0);
  assert.equal(p.feasible, true);
  assert.ok(near(p.fraction, 0.5));
  assert.ok(near(p.volumeL, 50));
  assert.equal(p.resultValue, 20);
});

test("planForTarget: replacement water offsets the achievable fraction", () => {
  // current 40, target 20, tap water at 10 ppm → f = (40-20)/(40-10) = 0.6667
  const p = planForTarget(90, 40, 20, 10);
  assert.ok(near(p.fraction, 20 / 30));
  assert.ok(near(p.volumeL, 90 * (20 / 30)));
  assert.equal(p.resultValue, 20);
});

test("planForTarget: already at/below target needs no change", () => {
  const p = planForTarget(100, 15, 20, 0);
  assert.equal(p.feasible, true);
  assert.equal(p.fraction, 0);
  assert.equal(p.volumeL, 0);
  assert.match(p.reason, /no water change/i);
});

test("planForTarget: target below replacement is unreachable in one change", () => {
  const p = planForTarget(100, 40, 3, 5); // target 3 < replacement 5
  assert.equal(p.feasible, false);
  assert.equal(p.fraction, 1);
  assert.equal(p.volumeL, 100);
  assert.equal(p.resultValue, 5); // best a full change can do
  assert.match(p.reason, /100%/);
});

test("planForTarget: dirty replacement water can't dilute down", () => {
  const p = planForTarget(100, 40, 20, 40);
  assert.equal(p.feasible, false);
  assert.match(p.reason, /isn't cleaner/i);
});

test("planForTarget: zero volume is rejected", () => {
  const p = planForTarget(0, 40, 20, 0);
  assert.equal(p.feasible, false);
  assert.match(p.reason, /volume/i);
});

test("changesForTarget: repeated 25% changes to go 40→20 with clean water", () => {
  // 40·0.75^n ≤ 20 → n = ceil(ln0.5/ln0.75) = ceil(2.409) = 3
  assert.equal(changesForTarget(40, 20, 0, 0.25), 3);
});

test("changesForTarget: already there is zero; unreachable is null", () => {
  assert.equal(changesForTarget(20, 20, 0, 0.25), 0);
  assert.equal(changesForTarget(40, 20, 40, 0.25), null); // replacement not clean
  assert.equal(changesForTarget(40, 5, 10, 0.25), null); // target below replacement
  assert.equal(changesForTarget(40, 20, 0, 0), null); // silly change size
});
