// Water-change dilution math — a pure module (no React imports), so it loads
// under plain Node for tests. Used by the per-tank water-change calculator to
// turn "get nitrate from X down to Y" into "swap this many litres".
//
// Model: swapping a fraction f of the tank with replacement water of
// concentration `replacement` mixes to
//     result = current·(1 − f) + replacement·f
// This holds for any accumulating, dilution-governed measure (nitrate, TDS) in
// consistent units (ppm). It does NOT model pH (logarithmic) or temperature.

// Resulting concentration after swapping fraction `f` (0..1) of the tank.
export function resultForFraction(
  current: number,
  replacement: number,
  fraction: number
): number {
  const f = Math.max(0, Math.min(1, fraction));
  return current * (1 - f) + replacement * f;
}

export type WaterChangePlan = {
  // True when a single change can reach the target exactly.
  feasible: boolean;
  fraction: number; // portion of the tank to swap, 0..1 (clamped)
  volumeL: number; // fraction × tank volume
  resultValue: number; // concentration actually reached (== target when feasible)
  reason?: string; // set when not feasible, or when no change is needed
};

// How much water to swap to bring `current` down to `target`, given replacement
// water at `replacement` (default 0 — clean tap/RO for nitrate). All values in
// the same unit (ppm). A single water change can only ever dilute toward the
// replacement concentration, so targets at/below it aren't fully reachable.
export function planForTarget(
  tankVolumeL: number,
  current: number,
  target: number,
  replacement = 0
): WaterChangePlan {
  const none = (reason: string, resultValue = current): WaterChangePlan => ({
    feasible: false,
    fraction: 0,
    volumeL: 0,
    resultValue,
    reason,
  });

  if (tankVolumeL <= 0) return none("Set the tank volume first.");
  if (target >= current) {
    return {
      feasible: true,
      fraction: 0,
      volumeL: 0,
      resultValue: current,
      reason: "Already at or below target — no water change needed.",
    };
  }
  if (replacement >= current) {
    return none("Replacement water isn't cleaner than the tank.");
  }

  const rawFraction = (current - target) / (current - replacement);
  if (rawFraction > 1) {
    // Target is at/below the replacement concentration: even a 100% change only
    // reaches `replacement`, so the target is unreachable in one change.
    return {
      feasible: false,
      fraction: 1,
      volumeL: tankVolumeL,
      resultValue: replacement,
      reason: `A single change can't reach ${target} — a 100% change only reaches ${replacement}.`,
    };
  }

  return {
    feasible: true,
    fraction: rawFraction,
    volumeL: rawFraction * tankVolumeL,
    resultValue: target,
  };
}

// How many repeated changes of a fixed size `fractionPerChange` (e.g. weekly
// 25%) it takes to bring `current` down to `target`. Returns 0 when already
// there, or null when unreachable (replacement not cleaner, or target below it).
export function changesForTarget(
  current: number,
  target: number,
  replacement: number,
  fractionPerChange: number
): number | null {
  if (target >= current) return 0;
  if (replacement >= current) return null;
  if (target <= replacement) return null; // asymptotic — never quite reached
  if (fractionPerChange <= 0 || fractionPerChange >= 1) return null;

  // result_n = replacement + (current − replacement)·(1 − p)^n ≤ target
  // → n ≥ ln((target − replacement)/(current − replacement)) / ln(1 − p)
  const ratio = (target - replacement) / (current - replacement);
  const n = Math.log(ratio) / Math.log(1 - fractionPerChange);
  return Math.ceil(n);
}
