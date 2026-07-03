import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Pressable,
  SectionList,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { AVAILABLE_FISH, Fish, FISH_BY_ID, Tank } from "./fishData";
import { FISH_THUMBS } from "./fishImages.generated";
import { Counter } from "./Counter";
import { FishImage } from "./FishImage";
import { COLORS } from "./fishDisplay";
import { useNav } from "./NavContext";
import { useFavorites } from "./FavoritesContext";
import { useCompare } from "./CompareContext";
import { scoreEntry } from "./search";
import { useRecentSearches } from "./recentSearches";
import { FilterSheet } from "./FilterSheet";
import { EmptyResults } from "./EmptyResults";
import {
  CATEGORIES,
  CategoryId,
  countActiveFilters,
  matchesFilters,
  SelectedFilters,
  toggleFilter,
} from "./fishFilters";
import { FIT_TIER_LABELS, SORT_MODES, SortId } from "./fishSort";
import { useUnits } from "./UnitContext";
import { useTanks } from "./TankContext";
import { previewFishInTank, scoreFishForTank } from "./rules";

// One fish row. Memoized so typing in the search box (which re-renders the
// screen) doesn't re-render rows whose props haven't changed. `issues` comes
// from the screen-level fit map, which only rebuilds when the active tank or
// unit system changes, so the array identity is stable between keystrokes.
const FishRow = memo(function FishRow({
  fish,
  count,
  issues,
  activeTank,
  favorite,
  inCompare,
  compareDisabled,
  onOpen,
  onAdd,
  onRemove,
  onToggleFavorite,
  onToggleCompare,
}: {
  fish: Fish;
  count: number;
  issues: string[] | null;
  activeTank: Tank | null;
  favorite: boolean;
  inCompare: boolean;
  compareDisabled: boolean;
  onOpen: (fish: Fish) => void;
  onAdd: (tankId: string, fish: Fish) => void;
  onRemove: (tankId: string, fish: Fish) => void;
  onToggleFavorite: (id: string) => void;
  onToggleCompare: (id: string) => void;
}) {
  return (
    <Pressable style={styles.row} onPress={() => onOpen(fish)}>
      {/* Bundled thumb first: instant and offline; remote only as a fallback. */}
      <FishImage
        source={FISH_THUMBS[fish.id] ?? fish.images?.[0]}
        style={styles.thumb}
      />
      <View style={styles.rowText}>
        <Text style={styles.fishName}>{fish.commonName}</Text>
        <Text style={styles.fishSci}>{fish.scientificName}</Text>
        {issues && (
          <Text
            style={[
              styles.fitBadge,
              { color: issues.length === 0 ? COLORS.green : COLORS.red },
            ]}
          >
            {issues.length === 0
              ? "✓ Fits this tank"
              : `⚠ ${issues.length} issue${issues.length > 1 ? "s" : ""}`}
          </Text>
        )}
      </View>
      <Pressable
        style={styles.heartTap}
        onPress={() => onToggleFavorite(fish.id)}
        hitSlop={8}
        accessibilityLabel={
          favorite ? "Remove from favorites" : "Add to favorites"
        }
      >
        <Text style={[styles.heart, favorite && styles.heartOn]}>
          {favorite ? "♥" : "♡"}
        </Text>
      </Pressable>
      <Pressable
        style={styles.compareTap}
        onPress={() => onToggleCompare(fish.id)}
        disabled={compareDisabled}
        hitSlop={8}
        accessibilityLabel={
          inCompare ? "Remove from comparison" : "Add to comparison"
        }
      >
        <Text
          style={[
            styles.compareIcon,
            inCompare && styles.compareIconOn,
            compareDisabled && styles.compareIconDisabled,
          ]}
        >
          ⇄
        </Text>
      </Pressable>
      {activeTank && (
        <Counter
          style={styles.addCluster}
          count={count}
          onAdd={() => onAdd(activeTank.id, fish)}
          onRemove={() => onRemove(activeTank.id, fish)}
        />
      )}
      <Text style={styles.chevron}>›</Text>
    </Pressable>
  );
});

// Group a pre-sorted list into sections; same-key fish are contiguous, so we
// only ever need to look at the last section while grouping.
function groupSections(
  fish: Fish[],
  keyOf: (fish: Fish) => string
): { key: string; data: Fish[] }[] {
  return fish.reduce<{ key: string; data: Fish[] }[]>((acc, f) => {
    const key = keyOf(f);
    const last = acc[acc.length - 1];
    if (last && last.key === key) last.data.push(f);
    else acc.push({ key, data: [f] });
    return acc;
  }, []);
}

const TIER_ORDER = { great: 0, workable: 1, poor: 2 } as const;

export default function SearchScreen() {
  const [query, setQuery] = useState("");
  const { recents, record, remove } = useRecentSearches(
    "aqua_app.recentFishSearches"
  );
  const [filters, setFilters] = useState<SelectedFilters>({});
  const [showFilters, setShowFilters] = useState(false);
  const [sortId, setSortId] = useState<SortId>("name");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [fitsOnly, setFitsOnly] = useState(false);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const { system } = useUnits();
  const { openFish, suggestion } = useNav();
  const { isFavoriteFish, toggleFavoriteFish, favoriteFishIds } = useFavorites();
  const { has: inCompare, toggle: toggleCompare, canAdd: canCompareMore } =
    useCompare();
  const {
    tanks,
    activeTank,
    activeTankId,
    setActiveTankId,
    addFishToTank,
    removeFishFromTank,
  } = useTanks();

  // A "Suggest fish" tap on a tank card lands here: select that tank and show
  // its best fits. The key marks each request so it's applied exactly once.
  const consumedSuggestionKey = useRef(0);
  useEffect(() => {
    if (suggestion && suggestion.key !== consumedSuggestionKey.current) {
      consumedSuggestionKey.current = suggestion.key;
      setActiveTankId(suggestion.tankId);
      setSortId("fit");
      setSortDir("asc");
      setFitsOnly(true);
    }
  }, [suggestion, setActiveTankId]);

  // Fit-sorting and the fits-only chip need a tank; fall back when it's gone.
  const effectiveSortId: SortId =
    sortId === "fit" && !activeTank ? "name" : sortId;

  // Compatibility of every catalog fish with the active tank. Rebuilt only
  // when the tank or unit system changes; rows, the fits-only filter and the
  // detail badge all share it.
  const issuesById = useMemo(() => {
    if (!activeTank) return null;
    return new Map(
      AVAILABLE_FISH.map((f) => [
        f.id,
        previewFishInTank(f, activeTank, system, FISH_BY_ID),
      ])
    );
  }, [activeTank, system]);

  // Fuzzy relevance score per fish for the current query (typo-tolerant, ranks
  // exact > prefix > substring > close typo). Null map when the box is empty —
  // then everything matches and the chosen sort mode applies. Rebuilt only on
  // query change.
  const scoreById = useMemo(() => {
    const q = query.trim();
    if (!q) return null;
    const map = new Map<string, number>();
    for (const fish of AVAILABLE_FISH) {
      const s = scoreEntry(q, fish.commonName, fish.scientificName);
      if (s != null) map.set(fish.id, s);
    }
    return map;
  }, [query]);

  // A fish passes when it matches the query (fuzzy), AND every active filter
  // category, AND (when the chips are on) fits the tank / is a favorite.
  const filteredFish = useMemo(() => {
    return AVAILABLE_FISH.filter(
      (fish) =>
        (!scoreById || scoreById.has(fish.id)) &&
        matchesFilters(fish, filters) &&
        (!fitsOnly || !issuesById || issuesById.get(fish.id)?.length === 0) &&
        (!favoritesOnly || favoriteFishIds.has(fish.id))
    );
  }, [scoreById, filters, fitsOnly, favoritesOnly, favoriteFishIds, issuesById]);
  const activeCount = countActiveFilters(filters);

  // Remember the term when a search actually leads somewhere (a result opened).
  // Read the live query from a ref so the row callback stays referentially
  // stable — otherwise every keystroke would re-render all rows.
  const queryRef = useRef(query);
  queryRef.current = query;
  const openFishAndRecord = useCallback(
    (fish: Fish) => {
      const q = queryRef.current.trim();
      if (q) record(q);
      openFish(fish);
    },
    [record, openFish]
  );

  // "Surprise me": open a random fish from the current result set (or the whole
  // catalog if the search/filters match nothing), for browsing inspiration.
  const openRandomFish = () => {
    const pool = filteredFish.length > 0 ? filteredFish : AVAILABLE_FISH;
    openFish(pool[Math.floor(Math.random() * pool.length)]);
  };

  // Best-fit scores for the whole catalog, only while fit-sorting.
  const fitScores = useMemo(() => {
    if (effectiveSortId !== "fit" || !activeTank) return null;
    return new Map(
      AVAILABLE_FISH.map((f) => [
        f.id,
        scoreFishForTank(f, activeTank, FISH_BY_ID),
      ])
    );
  }, [effectiveSortId, activeTank]);

  // Sort by the active mode, then group into sections by that mode's key.
  const sections = useMemo(() => {
    // A query is active → order by relevance (best matches first) in a single
    // section, overriding the sort chips (that's the point of searching).
    if (scoreById) {
      const sorted = [...filteredFish].sort((a, b) => {
        const d = (scoreById.get(b.id) ?? 0) - (scoreById.get(a.id) ?? 0);
        return d !== 0 ? d : a.commonName.localeCompare(b.commonName);
      });
      return [{ key: "Best matches", data: sorted }];
    }
    if (fitScores) {
      const sorted = [...filteredFish].sort((a, b) => {
        const fa = fitScores.get(a.id)!;
        const fb = fitScores.get(b.id)!;
        const d =
          TIER_ORDER[fa.tier] - TIER_ORDER[fb.tier] ||
          fb.score - fa.score ||
          a.commonName.localeCompare(b.commonName);
        return sortDir === "asc" ? d : -d;
      });
      return groupSections(
        sorted,
        (f) => FIT_TIER_LABELS[fitScores.get(f.id)!.tier]
      );
    }
    const sortMode =
      SORT_MODES.find((m) => m.id === effectiveSortId) ?? SORT_MODES[0];
    const sorted = [...filteredFish].sort((a, b) =>
      sortDir === "asc" ? sortMode.compare(a, b) : -sortMode.compare(a, b)
    );
    return groupSections(sorted, sortMode.sectionKey);
  }, [filteredFish, effectiveSortId, sortDir, fitScores, scoreById]);

  // Per-species count in the active tank, so rows don't scan the stock list.
  const countBySpeciesId = useMemo(
    () =>
      new Map(activeTank?.stock.map((e) => [e.speciesId, e.count]) ?? []),
    [activeTank]
  );

  const header = (
    <>
      <Text style={styles.title}>Fish</Text>
      {tanks.length === 0 ? (
        <Text style={styles.banner}>
          Create a tank on the Tanks tab to see what fits here.
        </Text>
      ) : (
        <View style={styles.tankPickerRow}>
          <Text style={styles.tankPickerLabel}>For tank</Text>
          {tanks.map((t) => {
            const sel = t.id === activeTankId;
            return (
              <Pressable
                key={t.id}
                style={[styles.tankChip, sel && styles.tankChipActive]}
                onPress={() => setActiveTankId(t.id)}
              >
                <Text
                  style={[
                    styles.tankChipText,
                    sel && styles.tankChipTextActive,
                  ]}
                >
                  {t.name}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}

      <View style={styles.searchRow}>
        <TextInput
          style={styles.search}
          placeholder="Search fish..."
          placeholderTextColor={COLORS.placeholder}
          value={query}
          onChangeText={setQuery}
          autoCorrect={false}
        />
        <Pressable
          style={styles.diceButton}
          onPress={openRandomFish}
          accessibilityLabel="Open a random fish"
        >
          <Text style={styles.diceButtonText}>🎲</Text>
        </Pressable>
        <Pressable
          style={styles.filterButton}
          onPress={() => setShowFilters(true)}
        >
          <Text style={styles.filterButtonText}>
            Filters{activeCount > 0 ? ` (${activeCount})` : ""}
          </Text>
        </Pressable>
        {activeCount > 0 && (
          <Pressable style={styles.clearButton} onPress={() => setFilters({})}>
            <Text style={styles.clearButtonText}>Clear ✕</Text>
          </Pressable>
        )}
      </View>

      {query.trim() === "" && recents.length > 0 && (
        <View style={styles.recentRow}>
          <Text style={styles.sortLabel}>Recent</Text>
          {recents.map((term) => (
            <Pressable
              key={term}
              style={styles.recentChip}
              onPress={() => setQuery(term)}
            >
              <Text style={styles.recentChipText}>{term}</Text>
              <Pressable
                onPress={() => remove(term)}
                hitSlop={8}
                accessibilityLabel={`Remove ${term} from recent searches`}
              >
                <Text style={styles.recentX}>✕</Text>
              </Pressable>
            </Pressable>
          ))}
        </View>
      )}

      <View style={styles.sortRow}>
        <Pressable
          style={[styles.sortChip, favoritesOnly && styles.favChipActive]}
          onPress={() => setFavoritesOnly((v) => !v)}
        >
          <Text
            style={[
              styles.sortChipText,
              favoritesOnly && styles.sortChipTextActive,
            ]}
          >
            {favoritesOnly ? "♥" : "♡"} Favorites
            {favoriteFishIds.size > 0 ? ` (${favoriteFishIds.size})` : ""}
          </Text>
        </Pressable>
        <Text style={styles.sortLabel}>Sort</Text>
        {SORT_MODES.map((mode) => {
          const active = mode.id === effectiveSortId;
          return (
            <Pressable
              key={mode.id}
              style={[styles.sortChip, active && styles.sortChipActive]}
              onPress={() => {
                if (active) {
                  setSortDir((d) => (d === "asc" ? "desc" : "asc"));
                } else {
                  setSortId(mode.id);
                  setSortDir("asc");
                }
              }}
            >
              <Text
                style={[
                  styles.sortChipText,
                  active && styles.sortChipTextActive,
                ]}
              >
                {mode.label}
                {active ? (sortDir === "asc" ? " ↑" : " ↓") : ""}
              </Text>
            </Pressable>
          );
        })}
        {activeTank && (
          <Pressable
            style={[
              styles.sortChip,
              effectiveSortId === "fit" && styles.sortChipActive,
            ]}
            onPress={() => {
              if (effectiveSortId === "fit") {
                setSortDir((d) => (d === "asc" ? "desc" : "asc"));
              } else {
                setSortId("fit");
                setSortDir("asc");
              }
            }}
          >
            <Text
              style={[
                styles.sortChipText,
                effectiveSortId === "fit" && styles.sortChipTextActive,
              ]}
            >
              Best fit
              {effectiveSortId === "fit"
                ? sortDir === "asc"
                  ? " ↑"
                  : " ↓"
                : ""}
            </Text>
          </Pressable>
        )}
        {activeTank && (
          <Pressable
            style={[styles.sortChip, fitsOnly && styles.sortChipActive]}
            onPress={() => setFitsOnly((v) => !v)}
          >
            <Text
              style={[
                styles.sortChipText,
                fitsOnly && styles.sortChipTextActive,
              ]}
            >
              ✓ Fits my tank
            </Text>
          </Pressable>
        )}
      </View>
    </>
  );

  return (
    <>
    <SectionList
      style={styles.screen}
      contentContainerStyle={styles.content}
      sections={sections}
      keyExtractor={(fish) => fish.id}
      stickySectionHeadersEnabled={false}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={header}
      ListEmptyComponent={
        <EmptyResults
          icon="🔍"
          message={
            query.trim()
              ? `No fish match “${query.trim()}”`
              : "No fish match these filters"
          }
          onClear={
            query.trim() || activeCount > 0 || fitsOnly || favoritesOnly
              ? () => {
                  setQuery("");
                  setFilters({});
                  setFitsOnly(false);
                  setFavoritesOnly(false);
                }
              : undefined
          }
        />
      }
      renderSectionHeader={({ section }) => (
        <Text style={styles.sectionHeader}>{section.key}</Text>
      )}
      renderItem={({ item }) => (
        <FishRow
          fish={item}
          count={countBySpeciesId.get(item.id) ?? 0}
          issues={issuesById?.get(item.id) ?? null}
          activeTank={activeTank}
          favorite={isFavoriteFish(item.id)}
          inCompare={inCompare(item.id)}
          compareDisabled={!inCompare(item.id) && !canCompareMore}
          onOpen={openFishAndRecord}
          onAdd={addFishToTank}
          onRemove={removeFishFromTank}
          onToggleFavorite={toggleFavoriteFish}
          onToggleCompare={toggleCompare}
        />
      )}
    />
    <FilterSheet
      visible={showFilters}
      categories={CATEGORIES}
      filters={filters}
      activeCount={countActiveFilters(filters)}
      onToggle={(cat, opt) =>
        setFilters((prev) => toggleFilter(prev, cat as CategoryId, opt))
      }
      onClear={() => setFilters({})}
      onClose={() => setShowFilters(false)}
      resultCount={filteredFish.length}
      resultNoun="fish"
      system={system}
    />
    </>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  content: {
    paddingTop: 70,
    paddingHorizontal: 20,
    paddingBottom: 40,
  },
  title: {
    fontSize: 28,
    fontWeight: "bold",
    color: "white",
    marginBottom: 8,
  },
  banner: {
    color: COLORS.soft,
    fontSize: 15,
    marginBottom: 16,
  },
  tankPickerRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 14,
  },
  tankPickerLabel: {
    color: COLORS.muted,
    fontSize: 13,
    fontWeight: "bold",
    marginRight: 2,
  },
  tankChip: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.chipBorder,
  },
  tankChipActive: {
    backgroundColor: COLORS.accent,
    borderColor: COLORS.accent,
  },
  tankChipText: {
    color: COLORS.muted,
    fontSize: 13,
    fontWeight: "600",
  },
  tankChipTextActive: {
    color: "white",
  },
  searchRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 8,
  },
  search: {
    flex: 1,
    backgroundColor: COLORS.surface,
    color: "white",
    fontSize: 16,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 10,
  },
  diceButton: {
    backgroundColor: COLORS.surface,
    borderRadius: 10,
    paddingHorizontal: 14,
    justifyContent: "center",
  },
  diceButtonText: {
    fontSize: 18,
  },
  filterButton: {
    backgroundColor: COLORS.surface,
    borderRadius: 10,
    paddingHorizontal: 16,
    justifyContent: "center",
  },
  filterButtonText: {
    color: COLORS.link,
    fontSize: 15,
    fontWeight: "bold",
  },
  clearButton: {
    backgroundColor: COLORS.surface,
    borderRadius: 10,
    paddingHorizontal: 14,
    justifyContent: "center",
  },
  clearButtonText: {
    color: COLORS.danger,
    fontSize: 15,
    fontWeight: "bold",
  },
  sortRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 8,
  },
  recentRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 10,
  },
  recentChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: COLORS.surface,
  },
  recentChipText: {
    color: COLORS.soft,
    fontSize: 13,
    fontWeight: "600",
  },
  recentX: {
    color: COLORS.muted,
    fontSize: 12,
    fontWeight: "bold",
  },
  sortLabel: {
    color: COLORS.muted,
    fontSize: 13,
    fontWeight: "bold",
    marginRight: 2,
  },
  sortChip: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.chipBorder,
  },
  sortChipActive: {
    backgroundColor: COLORS.accent,
    borderColor: COLORS.accent,
  },
  sortChipText: {
    color: COLORS.muted,
    fontSize: 13,
    fontWeight: "600",
  },
  sortChipTextActive: {
    color: "white",
  },
  sectionHeader: {
    color: COLORS.accent,
    fontSize: 14,
    fontWeight: "bold",
    marginTop: 18,
    marginBottom: 2,
    paddingBottom: 4,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.surface,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.surface,
  },
  thumb: {
    width: 52,
    height: 52,
    borderRadius: 10,
    marginRight: 12,
  },
  rowText: {
    flex: 1,
  },
  fishName: {
    color: "white",
    fontSize: 17,
  },
  fishSci: {
    color: COLORS.muted,
    fontSize: 13,
    fontStyle: "italic",
    marginTop: 2,
  },
  fitBadge: {
    fontSize: 13,
    fontWeight: "600",
    marginTop: 3,
  },
  addCluster: {
    marginLeft: 8,
  },
  heartTap: {
    paddingHorizontal: 4,
    marginLeft: 4,
  },
  heart: {
    color: COLORS.muted,
    fontSize: 20,
  },
  heartOn: {
    color: COLORS.red,
  },
  compareTap: {
    paddingHorizontal: 4,
    marginLeft: 2,
  },
  compareIcon: {
    color: COLORS.muted,
    fontSize: 19,
    fontWeight: "bold",
  },
  compareIconOn: {
    color: COLORS.accent,
  },
  compareIconDisabled: {
    opacity: 0.3,
  },
  favChipActive: {
    backgroundColor: COLORS.red,
    borderColor: COLORS.red,
  },
  chevron: {
    color: COLORS.muted,
    fontSize: 24,
    marginLeft: 8,
  },
});
