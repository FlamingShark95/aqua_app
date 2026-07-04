import { useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { useUnits } from "./UnitContext";
import { COLORS } from "./fishDisplay";
import { planForTarget, resultForFraction } from "./waterChange";
import { formatVolume, parseNum as num } from "./units";

// A per-tank water-change calculator: enter the current and target nitrate (and
// optionally the replacement water's nitrate), and it works out how much water
// to swap. Nitrate is the parameter a water change actually dilutes, so values
// are plain ppm (no unit conversion); only the resulting volume localizes.
export function WaterChangeCalculator({
  tankVolumeL,
  initialCurrent,
}: {
  tankVolumeL: number;
  initialCurrent?: number | null;
}) {
  const { system } = useUnits();
  const [current, setCurrent] = useState(
    initialCurrent != null ? String(Math.round(initialCurrent)) : ""
  );
  const [target, setTarget] = useState("20");
  const [replacement, setReplacement] = useState("0");

  const cur = num(current);
  const plan = planForTarget(tankVolumeL, cur, num(target), num(replacement));
  const pct = Math.round(plan.fraction * 100);
  const hasCurrent = current.trim() !== "";

  // Quick reference: where common change sizes would land the nitrate.
  const quick = [0.25, 0.5].map((f) => ({
    pct: f * 100,
    value: Math.round(resultForFraction(cur, num(replacement), f)),
  }));

  return (
    <View style={styles.card}>
      <View style={styles.fieldsRow}>
        <View style={styles.field}>
          <Text style={styles.fieldLabel}>Current</Text>
          <TextInput
            style={styles.input}
            placeholder="ppm"
            placeholderTextColor={COLORS.placeholder}
            keyboardType="numeric"
            value={current}
            onChangeText={setCurrent}
          />
        </View>
        <View style={styles.field}>
          <Text style={styles.fieldLabel}>Target</Text>
          <TextInput
            style={styles.input}
            placeholder="ppm"
            placeholderTextColor={COLORS.placeholder}
            keyboardType="numeric"
            value={target}
            onChangeText={setTarget}
          />
        </View>
        <View style={styles.field}>
          <Text style={styles.fieldLabel}>Tap water</Text>
          <TextInput
            style={styles.input}
            placeholder="ppm"
            placeholderTextColor={COLORS.placeholder}
            keyboardType="numeric"
            value={replacement}
            onChangeText={setReplacement}
          />
        </View>
      </View>

      {!hasCurrent ? (
        <Text style={styles.hint}>
          Enter your current nitrate (from a test) to size a water change.
        </Text>
      ) : plan.feasible && plan.fraction > 0 ? (
        <>
          <Text style={styles.result}>
            Swap {formatVolume(plan.volumeL, system)} · about {pct}%
          </Text>
          <Text style={styles.resultSub}>
            brings nitrate to {Math.round(plan.resultValue)} ppm
          </Text>
          <Text style={styles.quick}>
            25% → {quick[0].value} ppm · 50% → {quick[1].value} ppm
          </Text>
        </>
      ) : (
        <Text style={[styles.result, !plan.feasible && styles.resultWarn]}>
          {plan.reason}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 12,
    padding: 14,
    marginBottom: 8,
  },
  fieldsRow: {
    flexDirection: "row",
    gap: 8,
  },
  field: { flex: 1 },
  fieldLabel: {
    color: COLORS.muted,
    fontSize: 12,
    marginBottom: 4,
  },
  input: {
    backgroundColor: COLORS.surfaceDeep,
    color: "white",
    fontSize: 15,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 8,
  },
  hint: {
    color: COLORS.muted,
    fontSize: 13,
    fontStyle: "italic",
    marginTop: 12,
  },
  result: {
    color: "white",
    fontSize: 17,
    fontWeight: "bold",
    marginTop: 14,
  },
  resultWarn: {
    color: COLORS.dangerText,
    fontSize: 14,
    fontWeight: "600",
  },
  resultSub: {
    color: COLORS.soft,
    fontSize: 14,
    marginTop: 2,
  },
  quick: {
    color: COLORS.muted,
    fontSize: 13,
    marginTop: 8,
  },
});
