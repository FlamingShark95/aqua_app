// Tests for the fuzzy search scorer (search.ts). Same harness as the other
// pure-logic suites: node:test against the CJS build in .test-dist/. These pin
// the ranking tiers and typo tolerance the Fish/Plants search depends on.
// Run with `npm test`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { normalize, levenshtein, scoreText, scoreEntry } = require(
  "./.test-dist/search.js"
);

test("normalize: lowercases, trims, strips diacritics", () => {
  assert.equal(normalize("  Corýdoras  "), "corydoras");
  assert.equal(normalize("Poecilia"), "poecilia");
  assert.equal(normalize("ÀÉÎ"), "aei");
});

test("levenshtein: basic distances", () => {
  assert.equal(levenshtein("cat", "cat"), 0);
  assert.equal(levenshtein("cardnal", "cardinal"), 1); // one deletion
  assert.equal(levenshtein("kitten", "sitting"), 3);
  assert.equal(levenshtein("", "abc"), 3);
});

test("levenshtein: honours the ceiling with an early bail", () => {
  // Distance is 3 but we cap at 1 → returns max+1, not the true distance.
  assert.equal(levenshtein("kitten", "sitting", 1), 2);
  // Length gap alone exceeds the ceiling.
  assert.equal(levenshtein("a", "abcdef", 2), 3);
});

test("scoreText: exact match scores highest", () => {
  assert.equal(scoreText("cardinal tetra", "Cardinal Tetra"), 1000);
});

test("scoreText: tier ordering — exact > prefix > word-prefix > substring", () => {
  const exact = scoreText("cardinal tetra", "Cardinal Tetra");
  const prefix = scoreText("cardinal", "Cardinal Tetra");
  const wordPrefix = scoreText("tetra", "Cardinal Tetra");
  const substring = scoreText("rdinal", "Cardinal Tetra");
  assert.ok(exact > prefix, "exact beats prefix");
  assert.ok(prefix > wordPrefix, "prefix beats word-prefix");
  assert.ok(wordPrefix > substring, "word-prefix beats substring");
  assert.ok(substring != null && substring > 0);
});

test("scoreText: fuzzy typo still matches", () => {
  assert.ok(scoreText("cardnal", "Cardinal Tetra") != null); // missing letter
  assert.ok(scoreText("corydras", "Corydoras") != null); // missing letter
  assert.ok(scoreText("neom", "Neon Tetra") != null); // typo in a word
});

test("scoreText: unrelated query does not match", () => {
  assert.equal(scoreText("zebra", "Cardinal Tetra"), null);
  assert.equal(scoreText("xyzzy", "Guppy"), null);
});

test("scoreText: very short queries are exact/substring only (no fuzzy)", () => {
  // 3-char query: "gup" is a prefix of Guppy → matches...
  assert.ok(scoreText("gup", "Guppy") != null);
  // ...but "gyp" (a typo) must NOT fuzzy-match at length 3.
  assert.equal(scoreText("gyp", "Guppy"), null);
});

test("scoreText: empty query is a neutral match", () => {
  assert.equal(scoreText("", "Anything"), 0);
  assert.equal(scoreText("   ", "Anything"), 0);
});

test("scoreEntry: keeps the better of common/scientific, discounting sci", () => {
  // Common-name exact (1000) beats a scientific-name hit.
  const s = scoreEntry("neon tetra", "Neon Tetra", "Paracheirodon innesi");
  assert.equal(s, 1000);
  // Only the scientific name matches → still found, but discounted below 1000.
  const sci = scoreEntry("paracheirodon", "Neon Tetra", "Paracheirodon innesi");
  assert.ok(sci != null && sci < 1000);
  // Neither matches → null.
  assert.equal(scoreEntry("zebra", "Neon Tetra", "Paracheirodon innesi"), null);
});

test("scoreEntry: a common-name hit outranks a scientific-only hit", () => {
  const commonHit = scoreEntry("tetra", "Cardinal Tetra", "Paracheirodon axelrodi");
  const sciHit = scoreEntry("paracheirodon", "Cardinal Tetra", "Paracheirodon axelrodi");
  assert.ok(commonHit > sciHit);
});
