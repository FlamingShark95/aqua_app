import { ScrollView, StyleSheet, Text, Pressable, View } from "react-native";
import { Fish, FISH_BY_ID } from "./fishData";
import { FISH_THUMBS } from "./fishImages.generated";
import { FishImage } from "./FishImage";
import { useUnits } from "./UnitContext";
import { useCompare } from "./CompareContext";
import {
  careMap,
  COLORS,
  dietMap,
  tankRegionLabel,
  temperamentMap,
  waterTypeLabel,
} from "./fishDisplay";
import {
  formatLength,
  formatLengthRange,
  formatTempRange,
  formatVolume,
  lengthUnit,
  lengthValue,
} from "./units";
import { UnitSystem } from "./units";

const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// One comparison row: a label and, per fish, a value with an optional accent
// colour (reused from the badge palette so temperament/diet/care read at a
// glance). `color` undefined → default text colour.
type Cell = { text: string; color?: string };
type Row = { label: string; cells: Cell[] };

function buildRows(fish: Fish[], system: UnitSystem): Row[] {
  const plain = (text: string): Cell => ({ text });
  return [
    {
      label: "Adult size",
      cells: fish.map((f) =>
        plain(
          f.adultSizeMinCm
            ? formatLengthRange(f.adultSizeMinCm, f.adultSizeCm, system)
            : formatLength(f.adultSizeCm, system)
        )
      ),
    },
    {
      label: "Min tank",
      cells: fish.map((f) => plain(formatVolume(f.minTankVolumeL, system))),
    },
    {
      label: "Footprint",
      cells: fish.map((f) =>
        plain(
          `${lengthValue(f.minFootprintCm.length, system)}×${lengthValue(
            f.minFootprintCm.width,
            system
          )} ${lengthUnit(system)}`
        )
      ),
    },
    {
      label: "Temperament",
      cells: fish.map((f) => ({
        text: temperamentMap[f.temperament].text,
        color: temperamentMap[f.temperament].color,
      })),
    },
    {
      label: "Diet",
      cells: fish.map((f) => ({
        text: dietMap[f.diet].text,
        color: dietMap[f.diet].color,
      })),
    },
    {
      label: "Care",
      cells: fish.map((f) => ({
        text: careMap[f.careLevel].text,
        color: careMap[f.careLevel].color,
      })),
    },
    {
      label: "Min group",
      cells: fish.map((f) =>
        plain(
          f.maxGroupSize
            ? `${f.minGroupSize}–${f.maxGroupSize}`
            : `${f.minGroupSize}`
        )
      ),
    },
    {
      label: "Temperature",
      cells: fish.map((f) => plain(formatTempRange(f.tempMinC, f.tempMaxC, system))),
    },
    {
      label: "pH",
      cells: fish.map((f) => plain(`${f.phMin}–${f.phMax}`)),
    },
    {
      label: "Water",
      cells: fish.map((f) => plain(waterTypeLabel(f))),
    },
    {
      label: "Region",
      cells: fish.map((f) => plain(tankRegionLabel(f))),
    },
    {
      label: "Rarity",
      cells: fish.map((f) => plain(titleCase(f.rarity))),
    },
    {
      label: "Price",
      cells: fish.map((f) => plain(f.priceRange)),
    },
    {
      label: "Lifespan",
      cells: fish.map((f) =>
        plain(
          f.lifeExpectancyYears
            ? f.lifeExpectancyMaxYears
              ? `${f.lifeExpectancyYears}–${f.lifeExpectancyMaxYears} yrs`
              : `${f.lifeExpectancyYears} yrs`
            : "—"
        )
      ),
    },
    {
      label: "Origin",
      cells: fish.map((f) => plain(f.origin)),
    },
  ];
}

export default function CompareScreen({ onBack }: { onBack: () => void }) {
  const { system } = useUnits();
  const { ids, remove, clear } = useCompare();
  const fish = ids
    .map((id) => FISH_BY_ID.get(id))
    .filter((f): f is Fish => f != null);

  const rows = fish.length >= 2 ? buildRows(fish, system) : [];

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.headerRow}>
        <Pressable style={styles.backButton} onPress={onBack} hitSlop={8}>
          <Text style={styles.backChevron}>‹</Text>
        </Pressable>
        {fish.length > 0 && (
          <Pressable onPress={clear} hitSlop={8}>
            <Text style={styles.clearText}>Clear all</Text>
          </Pressable>
        )}
      </View>

      <Text style={styles.title}>Compare</Text>

      {fish.length < 2 ? (
        <Text style={styles.hint}>
          Add at least two fish to compare — tap “Compare” on a fish’s details or
          the ⇄ icon in the fish list.
        </Text>
      ) : (
        <>
          {/* Column headers: a thumbnail + name per fish, with a remove ✕. */}
          <View style={styles.headerCells}>
            <View style={styles.labelCol} />
            {fish.map((f) => (
              <View key={f.id} style={styles.fishCol}>
                <FishImage
                  source={FISH_THUMBS[f.id] ?? f.images?.[0]}
                  style={styles.thumb}
                />
                <Text style={styles.fishName} numberOfLines={2}>
                  {f.commonName}
                </Text>
                <Pressable onPress={() => remove(f.id)} hitSlop={8}>
                  <Text style={styles.removeX}>✕</Text>
                </Pressable>
              </View>
            ))}
          </View>

          <View style={styles.table}>
            {rows.map((row, i) => (
              <View
                key={row.label}
                style={[styles.row, i < rows.length - 1 && styles.rowDivider]}
              >
                <Text style={styles.rowLabel}>{row.label}</Text>
                {row.cells.map((cell, j) => (
                  <Text
                    key={j}
                    style={[
                      styles.cell,
                      cell.color ? { color: cell.color, fontWeight: "700" } : null,
                    ]}
                  >
                    {cell.text}
                  </Text>
                ))}
              </View>
            ))}
          </View>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
  content: { paddingTop: 60, paddingHorizontal: 20, paddingBottom: 60 },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  backChevron: { color: "white", fontSize: 26, lineHeight: 28, marginTop: -2 },
  clearText: { color: COLORS.danger, fontSize: 14, fontWeight: "bold" },
  title: {
    fontSize: 28,
    fontWeight: "bold",
    color: "white",
    marginTop: 8,
    marginBottom: 16,
  },
  hint: {
    color: COLORS.soft,
    fontSize: 15,
    lineHeight: 22,
  },
  headerCells: {
    flexDirection: "row",
    alignItems: "flex-end",
    marginBottom: 8,
  },
  labelCol: { width: 96 },
  fishCol: {
    flex: 1,
    alignItems: "center",
    paddingHorizontal: 4,
  },
  thumb: { width: 54, height: 54, borderRadius: 10, marginBottom: 6 },
  fishName: {
    color: "white",
    fontSize: 13,
    fontWeight: "600",
    textAlign: "center",
    marginBottom: 4,
  },
  removeX: { color: COLORS.muted, fontSize: 13, fontWeight: "bold" },
  table: {
    backgroundColor: COLORS.surface,
    borderRadius: 12,
    paddingHorizontal: 12,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
  },
  rowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: COLORS.divider,
  },
  rowLabel: {
    width: 96,
    color: COLORS.muted,
    fontSize: 13,
    fontWeight: "600",
  },
  cell: {
    flex: 1,
    color: COLORS.text,
    fontSize: 13,
    textAlign: "center",
    paddingHorizontal: 2,
  },
});
