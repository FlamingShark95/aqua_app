// Tests for the auto-stocking generator (stocking.ts). Same harness as the
// other pure-logic suites: node:test against the CJS build in .test-dist/.
// These pin the guarantees the wizard relies on: everything proposed fits the
// tank, stays within the bioload budget and species cap, honours schooling
// counts, avoids predator/prey pairs, and is deterministic.
// Run with `npm test`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { generateStocking, STOCKING_THEMES, THEME_BY_ID, BIOLOAD_TARGET } =
  require("./.test-dist/stocking.js");
const { environmentIssues, canEat, fishBioloadL } = require(
  "./.test-dist/rules.js"
);

// Minimal Fish factory — only the fields the generator/rules read.
function fish(over) {
  return {
    id: over.id,
    commonName: over.commonName ?? over.id,
    scientificName: over.scientificName ?? "Genus species",
    adultSizeCm: over.adultSizeCm ?? 4,
    minTankVolumeL: over.minTankVolumeL ?? 40,
    minFootprintCm: over.minFootprintCm ?? { length: 50, width: 25 },
    temperament: over.temperament ?? "peaceful",
    diet: over.diet ?? "omnivore",
    minGroupSize: over.minGroupSize ?? 6,
    tempMinC: over.tempMinC ?? 22,
    tempMaxC: over.tempMaxC ?? 28,
    phMin: over.phMin ?? 6.0,
    phMax: over.phMax ?? 7.8,
    tankRegion: over.tankRegion ?? "middle",
    careLevel: over.careLevel ?? "beginner",
    waterType: over.waterType ?? "freshwater",
    ...over,
  };
}

const TANK = {
  id: "t1",
  name: "Test",
  volumeL: 120,
  lengthCm: 80,
  widthCm: 35,
  tempC: 25,
  ph: 7.0,
  lightLevel: "medium",
  stock: [],
  plants: [],
};

const CATALOG = [
  fish({ id: "neon", adultSizeCm: 3, tankRegion: "middle", minGroupSize: 8 }),
  fish({ id: "rasbora", adultSizeCm: 4, tankRegion: "middle", minGroupSize: 8 }),
  fish({ id: "cory", adultSizeCm: 5, tankRegion: "bottom", minGroupSize: 6, minFootprintCm: { length: 60, width: 30 } }),
  fish({ id: "hatchet", adultSizeCm: 4, tankRegion: "top", minGroupSize: 6 }),
  fish({ id: "gourami", adultSizeCm: 11, tankRegion: "top", minGroupSize: 1, temperament: "semi", minTankVolumeL: 75, careLevel: "intermediate", minFootprintCm: { length: 60, width: 30 } }),
  // Excluded from community (too big) and needs a huge tank.
  fish({ id: "oscar", adultSizeCm: 35, tankRegion: "middle", minGroupSize: 1, temperament: "semi", minTankVolumeL: 300, careLevel: "intermediate", minFootprintCm: { length: 120, width: 45 } }),
  // Excluded everywhere by temperament (predatory).
  fish({ id: "pike", adultSizeCm: 30, tankRegion: "middle", minGroupSize: 1, temperament: "predatory", diet: "carnivore", minTankVolumeL: 200 }),
  // Wrong temperature for the tank (tank is 25 °C).
  fish({ id: "coldy", adultSizeCm: 4, tankRegion: "middle", minGroupSize: 6, tempMinC: 10, tempMaxC: 20 }),
];

const community = THEME_BY_ID.community;
const nano = THEME_BY_ID.nano;

test("themes: three defined, all exclude predatory", () => {
  assert.equal(STOCKING_THEMES.length, 3);
  for (const t of STOCKING_THEMES) {
    assert.ok(!t.temperaments.includes("predatory"));
  }
});

test("everything proposed actually fits the tank", () => {
  const stock = generateStocking(TANK, community, CATALOG);
  assert.ok(stock.length > 0);
  const byId = Object.fromEntries(CATALOG.map((f) => [f.id, f]));
  for (const entry of stock) {
    const f = byId[entry.speciesId];
    assert.equal(environmentIssues(f, TANK).length, 0, `${entry.speciesId} should fit`);
  }
});

test("stays within the bioload budget and species cap", () => {
  const stock = generateStocking(TANK, community, CATALOG);
  const byId = Object.fromEntries(CATALOG.map((f) => [f.id, f]));
  const load = stock.reduce(
    (sum, e) => sum + fishBioloadL(byId[e.speciesId]) * e.count,
    0
  );
  assert.ok(load <= TANK.volumeL * BIOLOAD_TARGET, "within bioload target");
  assert.ok(stock.length <= community.maxSpecies, "within species cap");
});

test("schooling species get a full school", () => {
  const stock = generateStocking(TANK, community, CATALOG);
  const byId = Object.fromEntries(CATALOG.map((f) => [f.id, f]));
  for (const e of stock) {
    const f = byId[e.speciesId];
    if (f.minGroupSize >= 6) assert.ok(e.count >= f.minGroupSize, `${f.id} full school`);
  }
});

test("spreads across regions when it can", () => {
  const stock = generateStocking(TANK, community, CATALOG);
  const byId = Object.fromEntries(CATALOG.map((f) => [f.id, f]));
  const regions = new Set(stock.map((e) => byId[e.speciesId].tankRegion));
  assert.ok(regions.size >= 2, "uses at least two regions");
});

test("never includes an unfit or wrong-temperament fish", () => {
  const stock = generateStocking(TANK, community, CATALOG);
  const ids = stock.map((e) => e.speciesId);
  assert.ok(!ids.includes("oscar"), "too big / needs 300 L");
  assert.ok(!ids.includes("pike"), "predatory excluded");
  assert.ok(!ids.includes("coldy"), "temperature mismatch");
});

test("nano theme only picks small species", () => {
  const stock = generateStocking(TANK, nano, CATALOG);
  const byId = Object.fromEntries(CATALOG.map((f) => [f.id, f]));
  assert.ok(stock.length > 0);
  for (const e of stock) {
    assert.ok(byId[e.speciesId].adultSizeCm <= nano.maxAdultSizeCm);
  }
  assert.ok(!stock.some((e) => e.speciesId === "gourami"), "11 cm gourami excluded");
});

test("deterministic — same tank + theme yields the same result", () => {
  const a = generateStocking(TANK, community, CATALOG);
  const b = generateStocking(TANK, community, CATALOG);
  assert.deepEqual(a, b);
});

test("skips a predator/prey pair (defensive predation check)", () => {
  // A theme that (unlike the shipped ones) admits predatory fish, to exercise
  // the conflict skip: the pike can eat the small neon (30 ≥ 3×3), so both must
  // never be chosen together.
  const predTheme = {
    id: "x",
    label: "x",
    description: "x",
    temperaments: ["peaceful", "predatory"],
    maxAdultSizeCm: 40,
    maxSpecies: 5,
  };
  const smallTank = { ...TANK, volumeL: 400, lengthCm: 150, widthCm: 50 };
  const stock = generateStocking(smallTank, predTheme, CATALOG);
  const ids = stock.map((e) => e.speciesId);
  const byId = Object.fromEntries(CATALOG.map((f) => [f.id, f]));
  for (const a of ids) {
    for (const b of ids) {
      if (a === b) continue;
      assert.ok(!canEat(byId[a], byId[b]), `${a} must not be able to eat ${b}`);
    }
  }
});

test("returns empty when nothing fits the tank", () => {
  const tiny = { ...TANK, volumeL: 5, lengthCm: 20, widthCm: 12 };
  assert.deepEqual(generateStocking(tiny, community, CATALOG), []);
});
