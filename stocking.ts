// Auto-stocking generator for the tank setup wizard — a pure module (like
// rules.ts / search.ts, no React imports) so it loads under plain Node for
// tests. Given a tank and a theme, it proposes a set of species that fit the
// tank, respect the bioload budget, fill different regions, and don't set up a
// predator/prey conflict. The catalog is passed in (normally AVAILABLE_FISH) so
// the function stays testable with a synthetic list.
//
// There is no family/"type" field in the catalog, so themes are expressed with
// the fields we do have: temperament, adult size, and the tank-fit checks the
// rules engine already owns. Everything here is deterministic (no randomness),
// so the same tank + theme always yields the same suggestion — and tests are stable.

import type { Fish, StockEntry, Tank } from "./fishData";
import { canEat, environmentIssues, fishBioloadL } from "./rules";

export type StockingTheme = {
  id: string;
  label: string;
  description: string;
  // Allowed temperaments. Predatory is never included — the wizard builds
  // peaceful setups only (aggression compatibility isn't modeled by the engine).
  temperaments: Fish["temperament"][];
  maxAdultSizeCm: number;
  maxSpecies: number;
  // When set, seed the build with one larger "centerpiece" species first.
  centerpiece?: boolean;
};

export const STOCKING_THEMES: StockingTheme[] = [
  {
    id: "community",
    label: "Peaceful community",
    description:
      "A friendly mix of peaceful species spread across all levels of the tank.",
    temperaments: ["peaceful", "semi"],
    maxAdultSizeCm: 15,
    maxSpecies: 5,
  },
  {
    id: "nano",
    label: "Nano / small species",
    description:
      "Tiny peaceful fish suited to smaller tanks — schooling nano species.",
    temperaments: ["peaceful"],
    maxAdultSizeCm: 5,
    maxSpecies: 5,
  },
  {
    id: "centerpiece",
    label: "Centerpiece + schoolers",
    description:
      "A standout centerpiece fish backed by one or two tidy schools.",
    temperaments: ["peaceful", "semi"],
    maxAdultSizeCm: 20,
    maxSpecies: 4,
    centerpiece: true,
  },
];

export const THEME_BY_ID: Record<string, StockingTheme> = STOCKING_THEMES.reduce(
  (acc, t) => {
    acc[t.id] = t;
    return acc;
  },
  {} as Record<string, StockingTheme>
);

// Fraction of tank volume the fish bioload should stay under, leaving headroom
// (filtration margin + room for the fish to grow into the tank).
export const BIOLOAD_TARGET = 0.85;

const CARE_RANK: Record<Fish["careLevel"], number> = {
  beginner: 0,
  intermediate: 1,
  advanced: 2,
};

// Treat a missing waterType as freshwater (the catalog default); the wizard only
// builds freshwater tanks.
function isFreshwater(fish: Fish): boolean {
  return (fish.waterType ?? "freshwater") !== "saltwater";
}

// Species that could go in this tank under this theme, before any budgeting.
function eligible(tank: Tank, theme: StockingTheme, fishList: Fish[]): Fish[] {
  return fishList.filter(
    (f) =>
      isFreshwater(f) &&
      theme.temperaments.includes(f.temperament) &&
      f.adultSizeCm <= theme.maxAdultSizeCm &&
      environmentIssues(f, tank).length === 0
  );
}

// Order eligible fish for a safe community: easiest care first, then smallest
// (small fish leave room for more species and read as peaceful), then by name
// for a deterministic tie-break.
function ranked(list: Fish[]): Fish[] {
  return [...list].sort(
    (a, b) =>
      CARE_RANK[a.careLevel] - CARE_RANK[b.careLevel] ||
      a.adultSizeCm - b.adultSizeCm ||
      a.commonName.localeCompare(b.commonName)
  );
}

// A sensible stocking count for one species: a full school for shoaling fish, a
// single for solitary species, otherwise the recommended minimum (pairs, trios).
function stockCount(fish: Fish): number {
  if (fish.minGroupSize >= 6) return fish.minGroupSize;
  if (fish.minGroupSize <= 1) return 1;
  return fish.minGroupSize;
}

// Generate a proposed stocking for `tank` under `theme`, drawing from `fishList`
// (pass the app's AVAILABLE_FISH). Returns species-reference entries ready to
// drop straight into a tank's `stock`. May be empty if nothing fits (e.g. a very
// small or oddly-parameterized tank) — the caller should handle that.
export function generateStocking(
  tank: Tank,
  theme: StockingTheme,
  fishList: Fish[]
): StockEntry[] {
  const pool = ranked(eligible(tank, theme, fishList));
  const budget = tank.volumeL * BIOLOAD_TARGET;

  const chosen: { fish: Fish; count: number }[] = [];
  let load = 0;

  const conflicts = (fish: Fish): boolean =>
    chosen.some((c) => canEat(fish, c.fish) || canEat(c.fish, fish));
  const alreadyChosen = (fish: Fish): boolean =>
    chosen.some((c) => c.fish.id === fish.id);

  const tryAdd = (fish: Fish): boolean => {
    if (chosen.length >= theme.maxSpecies) return false;
    if (alreadyChosen(fish) || conflicts(fish)) return false;
    const count = stockCount(fish);
    const cost = fishBioloadL(fish) * count;
    if (load + cost > budget) return false;
    chosen.push({ fish, count });
    load += cost;
    return true;
  };

  // Pass 1 (optional): seed with a larger centerpiece species. Largest-first
  // among eligible fish at least 8 cm, so the tank gets a visual anchor.
  if (theme.centerpiece) {
    const centerpieces = [...pool]
      .filter((f) => f.adultSizeCm >= 8)
      .sort((a, b) => b.adultSizeCm - a.adultSizeCm);
    for (const f of centerpieces) {
      if (tryAdd(f)) break;
    }
  }

  // Pass 2: fill different regions of the tank, best-ranked first, so the
  // suggestion spreads across bottom/middle/top rather than clustering.
  for (const region of ["bottom", "middle", "top"] as const) {
    const pick = pool.find((f) => f.tankRegion === region && !alreadyChosen(f));
    if (pick) tryAdd(pick);
  }

  // Pass 3: spend the remaining budget on more schools, best-ranked first.
  for (const f of pool) {
    if (chosen.length >= theme.maxSpecies) break;
    tryAdd(f);
  }

  return chosen.map((c) => ({ speciesId: c.fish.id, count: c.count }));
}
