// Fuzzy search scoring — pure module (no React/AsyncStorage imports, like
// rules.ts / maintenance.ts), so it loads under plain Node for tests. The Fish
// and Plants tabs use it to rank catalog entries against a typed query with
// typo tolerance: "cardnal" still finds Cardinal Tetra, "corydras" → Corydoras.
//
// A higher score is a better match. `null` means "no match" (filtered out).
// Callers score both the common and scientific name and keep the best.

// Lowercase, strip accents/diacritics (so "Corydoras" matches a query typed
// without them, and vice-versa), and collapse surrounding whitespace. The
// NFD + combining-marks strip is the standard dependency-free fold.
export function normalize(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // strip combining diacritical marks
    .toLowerCase()
    .trim();
}

// Levenshtein edit distance with an optional ceiling. When the distance is
// provably going to exceed `max`, it bails early and returns `max + 1` — this
// keeps per-keystroke scoring over the whole catalog cheap, since most words
// are nowhere near the query. Classic two-row dynamic program.
export function levenshtein(a: string, b: string, max = Infinity): number {
  if (a === b) return 0;
  const la = a.length;
  const lb = b.length;
  if (la === 0) return lb;
  if (lb === 0) return la;
  // A length gap alone already exceeds the ceiling — no need to compute.
  if (Math.abs(la - lb) > max) return max + 1;

  let prev = new Array(lb + 1);
  let curr = new Array(lb + 1);
  for (let j = 0; j <= lb; j++) prev[j] = j;

  for (let i = 1; i <= la; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= lb; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(
        prev[j] + 1, // deletion
        curr[j - 1] + 1, // insertion
        prev[j - 1] + cost // substitution
      );
      if (curr[j] < rowMin) rowMin = curr[j];
    }
    // Every cell in this row already exceeds the ceiling → final will too.
    if (rowMin > max) return max + 1;
    [prev, curr] = [curr, prev];
  }
  return prev[lb];
}

// Split a normalized string into alphanumeric word tokens.
function words(s: string): string[] {
  return s.split(/[^a-z0-9]+/).filter(Boolean);
}

// Edit-distance tolerance allowed for a fuzzy (typo) match, scaled to query
// length: short queries admit fewer typos so they don't match everything.
function fuzzyThreshold(len: number): number {
  if (len <= 3) return 0; // exact/substring only for very short queries
  if (len <= 5) return 1;
  if (len <= 8) return 2;
  return 3;
}

// Score one query against one target string. Returns a number (higher = better)
// or null for no match. Tiers, high→low: exact, whole-string prefix, any-word
// prefix, substring, then fuzzy (edit distance on the closest word).
export function scoreText(query: string, target: string): number | null {
  const q = normalize(query);
  if (q === "") return 0; // empty query matches everything, neutrally
  const t = normalize(target);
  if (t === "") return null;

  if (t === q) return 1000;
  if (t.startsWith(q)) return 900 - Math.min(t.length - q.length, 80);

  const toks = words(t);
  // Any word starts with the query (e.g. "tetra" → "Cardinal Tetra").
  if (toks.some((w) => w.startsWith(q))) return 820;

  const idx = t.indexOf(q);
  if (idx >= 0) return 700 - Math.min(idx, 60);

  // Fuzzy: the query is close (few typos) to the whole string or a word.
  const threshold = fuzzyThreshold(q.length);
  if (threshold === 0) return null;

  let best = Infinity;
  for (const w of [t, ...toks]) {
    // Only bother if lengths are within tolerance of each other.
    if (Math.abs(w.length - q.length) > threshold) continue;
    const d = levenshtein(q, w, threshold);
    if (d < best) best = d;
    if (best === 1) break; // can't do better than a single edit here
  }
  if (best <= threshold) return 500 - best * 120;
  return null;
}

// Score a catalog entry (common + scientific name). Keeps the better of the two,
// discounting scientific-name matches slightly so a common-name hit wins ties.
export function scoreEntry(
  query: string,
  commonName: string,
  scientificName: string
): number | null {
  const c = scoreText(query, commonName);
  const sRaw = scoreText(query, scientificName);
  const s = sRaw == null ? null : sRaw * 0.9;
  if (c == null && s == null) return null;
  return Math.max(c ?? -Infinity, s ?? -Infinity);
}
