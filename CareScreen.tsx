import { useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useTanks } from "./TankContext";
import { useUnits } from "./UnitContext";
import { useMaintenance } from "./MaintenanceContext";
import { useNav } from "./NavContext";
import { COLORS } from "./fishDisplay";
import {
  dueLabel,
  isSupplyLow,
  latestValue,
  ParameterKey,
  PARAMETERS,
  rangeStatus,
  RangeStatus,
  sortByUrgency,
  taskStatus,
  TaskUrgency,
} from "./maintenance";
import { formatTemp, parseNum as num } from "./units";

const STATUS_COLOR: Record<RangeStatus, string> = {
  good: COLORS.green,
  warn: COLORS.yellow,
  bad: COLORS.red,
};
const URGENCY_COLOR: Record<TaskUrgency, string> = {
  overdue: COLORS.red,
  due: COLORS.yellow,
  upcoming: COLORS.muted,
};

const SHORT: Record<ParameterKey, string> = {
  tempC: "T",
  ph: "pH",
  ammonia: "NH₃",
  nitrite: "NO₂",
  nitrate: "NO₃",
  gh: "GH",
  kh: "KH",
  tds: "TDS",
};

export default function CareScreen() {
  const { tanks } = useTanks();
  const { system } = useUnits();
  const { openTankCare } = useNav();
  const {
    forTank,
    supplies,
    completeTask,
    addSupply,
    updateSupply,
    deleteSupply,
  } = useMaintenance();

  const now = Date.now();

  // Everything overdue or due-now, across every tank, soonest first.
  const attention = tanks
    .flatMap((tank) =>
      forTank(tank.id).tasks.map((task) => ({
        tank,
        task,
        status: taskStatus(task, now),
      }))
    )
    .filter((a) => a.status.urgency !== "upcoming")
    .sort(
      (a, b) => (a.status.dueAt ?? -Infinity) - (b.status.dueAt ?? -Infinity)
    );
  const lowSupplies = supplies.filter(isSupplyLow);

  // --- Add-supply form ---
  const [sName, setSName] = useState("");
  const [sQty, setSQty] = useState("");
  const [sUnit, setSUnit] = useState("");
  const [sLow, setSLow] = useState("");
  function handleAddSupply() {
    const name = sName.trim();
    if (!name) return;
    addSupply({
      name,
      quantity: num(sQty),
      unit: sUnit.trim() || "units",
      lowThreshold: sLow.trim() ? num(sLow) : undefined,
    });
    setSName("");
    setSQty("");
    setSUnit("");
    setSLow("");
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Care</Text>

      {/* -------------------------------------------------------------- */}
      {/* Needs attention */}
      {/* -------------------------------------------------------------- */}
      <Text style={styles.sectionTitle}>Needs attention</Text>
      {attention.length === 0 && lowSupplies.length === 0 ? (
        <Text style={styles.empty}>
          All caught up — no tasks due and supplies are stocked.
        </Text>
      ) : (
        <View style={styles.card}>
          {attention.map(({ tank, task, status }) => (
            <View key={`${tank.id}:${task.id}`} style={styles.attnRow}>
              <Pressable
                style={styles.attnTap}
                onPress={() => openTankCare(tank.id)}
              >
                <Text style={styles.attnName}>{task.name}</Text>
                <Text style={styles.attnMeta}>
                  {tank.name} ·{" "}
                  <Text style={{ color: URGENCY_COLOR[status.urgency] }}>
                    {dueLabel(status)}
                  </Text>
                </Text>
              </Pressable>
              <Pressable
                style={styles.doneButton}
                onPress={() => completeTask(tank.id, task.id)}
                hitSlop={6}
              >
                <Text style={styles.doneButtonText}>Done</Text>
              </Pressable>
            </View>
          ))}
          {lowSupplies.map((s) => (
            <View key={s.id} style={styles.attnRow}>
              <View style={styles.attnTap}>
                <Text style={styles.attnName}>Low: {s.name}</Text>
                <Text style={styles.attnMeta}>
                  {s.quantity} {s.unit} left
                </Text>
              </View>
              <Text style={[styles.dueBadge, { color: COLORS.red }]}>
                restock
              </Text>
            </View>
          ))}
        </View>
      )}

      {/* -------------------------------------------------------------- */}
      {/* Per-tank summaries */}
      {/* -------------------------------------------------------------- */}
      <Text style={styles.sectionTitle}>Tanks</Text>
      {tanks.length === 0 ? (
        <Text style={styles.empty}>
          No tanks yet — create one on the Tanks tab.
        </Text>
      ) : (
        tanks.map((tank) => {
          const tm = forTank(tank.id);
          const nextTask = sortByUrgency(tm.tasks, now)[0];
          const nextStatus = nextTask ? taskStatus(nextTask, now) : null;
          const chips = PARAMETERS.map((p) => ({
            p,
            value: latestValue(tm.readings, p.key),
          })).filter((c) => c.value != null) as {
            p: (typeof PARAMETERS)[number];
            value: number;
          }[];
          return (
            <Pressable
              key={tank.id}
              style={styles.card}
              onPress={() => openTankCare(tank.id)}
            >
              <View style={styles.tankHeader}>
                <Text style={styles.tankName}>{tank.name}</Text>
                <Text style={styles.openHint}>Open ›</Text>
              </View>
              {nextTask && nextStatus ? (
                <Text style={styles.tankNext}>
                  Next: {nextTask.name} ·{" "}
                  <Text style={{ color: URGENCY_COLOR[nextStatus.urgency] }}>
                    {dueLabel(nextStatus)}
                  </Text>
                </Text>
              ) : (
                <Text style={styles.tankNextMuted}>No tasks set</Text>
              )}
              {chips.length > 0 ? (
                <View style={styles.chipRow}>
                  {chips.map(({ p, value }) => (
                    <View key={p.key} style={styles.readingChip}>
                      <Text style={styles.readingChipLabel}>{SHORT[p.key]}</Text>
                      <Text
                        style={[
                          styles.readingChipValue,
                          { color: STATUS_COLOR[rangeStatus(p.key, value)] },
                        ]}
                      >
                        {p.key === "tempC"
                          ? formatTemp(value, system)
                          : value.toFixed(p.decimals)}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : (
                <Text style={styles.tankNextMuted}>No readings logged</Text>
              )}
            </Pressable>
          );
        })
      )}

      {/* -------------------------------------------------------------- */}
      {/* Supplies (global inventory) */}
      {/* -------------------------------------------------------------- */}
      <Text style={styles.sectionTitle}>Supplies</Text>
      <View style={styles.card}>
        {supplies.length === 0 && (
          <Text style={styles.empty}>
            No supplies tracked — add test kits, conditioner, food, etc.
          </Text>
        )}
        {supplies.map((s) => {
          const low = isSupplyLow(s);
          return (
            <View key={s.id} style={styles.supplyRow}>
              <View style={styles.supplyInfo}>
                <Text style={styles.supplyName}>{s.name}</Text>
                <Text style={[styles.supplyMeta, low && { color: COLORS.red }]}>
                  {s.quantity} {s.unit}
                  {s.lowThreshold != null ? ` · low ≤ ${s.lowThreshold}` : ""}
                  {low ? " · restock" : ""}
                </Text>
              </View>
              <View style={styles.stepper}>
                <Pressable
                  style={styles.stepBtn}
                  onPress={() =>
                    updateSupply(s.id, {
                      quantity: Math.max(0, s.quantity - 1),
                    })
                  }
                  hitSlop={6}
                >
                  <Text style={styles.stepText}>−</Text>
                </Pressable>
                <Pressable
                  style={styles.stepBtn}
                  onPress={() => updateSupply(s.id, { quantity: s.quantity + 1 })}
                  hitSlop={6}
                >
                  <Text style={styles.stepText}>+</Text>
                </Pressable>
                <Pressable onPress={() => deleteSupply(s.id)} hitSlop={6}>
                  <Text style={styles.removeX}>✕</Text>
                </Pressable>
              </View>
            </View>
          );
        })}

        <Text style={styles.fieldLabel}>Add a supply</Text>
        <View style={styles.formRow}>
          <TextInput
            style={[styles.input, { flex: 2 }]}
            placeholder="Name"
            placeholderTextColor={COLORS.placeholder}
            value={sName}
            onChangeText={setSName}
          />
          <TextInput
            style={[styles.input, { flex: 1 }]}
            placeholder="Qty"
            placeholderTextColor={COLORS.placeholder}
            keyboardType="numeric"
            value={sQty}
            onChangeText={setSQty}
          />
        </View>
        <View style={styles.formRow}>
          <TextInput
            style={[styles.input, { flex: 1 }]}
            placeholder="Unit (mL, tests…)"
            placeholderTextColor={COLORS.placeholder}
            value={sUnit}
            onChangeText={setSUnit}
          />
          <TextInput
            style={[styles.input, { flex: 1 }]}
            placeholder="Low at (opt)"
            placeholderTextColor={COLORS.placeholder}
            keyboardType="numeric"
            value={sLow}
            onChangeText={setSLow}
          />
          <Pressable
            style={[styles.addButton, !sName.trim() && styles.addButtonDisabled]}
            disabled={!sName.trim()}
            onPress={handleAddSupply}
          >
            <Text style={styles.addButtonText}>Add</Text>
          </Pressable>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
  content: { paddingTop: 70, paddingHorizontal: 20, paddingBottom: 40 },
  title: { fontSize: 28, fontWeight: "bold", color: "white", marginBottom: 8 },
  sectionTitle: {
    color: COLORS.muted,
    fontSize: 13,
    fontWeight: "bold",
    letterSpacing: 1,
    textTransform: "uppercase",
    marginTop: 18,
    marginBottom: 8,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 12,
    padding: 14,
    marginBottom: 8,
  },
  empty: { color: COLORS.placeholder, fontSize: 14, fontStyle: "italic" },

  // Needs attention
  attnRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.divider,
  },
  attnTap: { flex: 1, marginRight: 10 },
  attnName: { color: "white", fontSize: 15, fontWeight: "600" },
  attnMeta: { color: COLORS.muted, fontSize: 12, marginTop: 2 },
  doneButton: {
    backgroundColor: COLORS.accent,
    borderRadius: 8,
    paddingVertical: 5,
    paddingHorizontal: 10,
  },
  doneButtonText: { color: "white", fontSize: 12, fontWeight: "bold" },
  dueBadge: { fontSize: 12, fontWeight: "bold" },

  // Tank summary
  tankHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  tankName: { color: "white", fontSize: 17, fontWeight: "bold" },
  openHint: { color: COLORS.link, fontSize: 13, fontWeight: "600" },
  tankNext: { color: COLORS.soft, fontSize: 13, marginTop: 4 },
  tankNextMuted: {
    color: COLORS.muted,
    fontSize: 13,
    fontStyle: "italic",
    marginTop: 4,
  },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 },
  readingChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: COLORS.surfaceDeep,
    borderRadius: 8,
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  readingChipLabel: { color: COLORS.muted, fontSize: 12 },
  readingChipValue: { fontSize: 13, fontWeight: "bold" },

  // Supplies
  supplyRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.divider,
  },
  supplyInfo: { flex: 1, marginRight: 10 },
  supplyName: { color: "white", fontSize: 15, fontWeight: "600" },
  supplyMeta: { color: COLORS.muted, fontSize: 12, marginTop: 2 },
  stepper: { flexDirection: "row", alignItems: "center", gap: 10 },
  stepBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: COLORS.surfaceDeep,
    alignItems: "center",
    justifyContent: "center",
  },
  stepText: { color: "white", fontSize: 18, fontWeight: "bold" },
  removeX: { color: COLORS.danger, fontSize: 15, fontWeight: "bold" },

  fieldLabel: {
    color: COLORS.muted,
    fontSize: 13,
    fontWeight: "bold",
    marginTop: 14,
    marginBottom: 8,
  },
  formRow: { flexDirection: "row", gap: 8, marginBottom: 8 },
  input: {
    backgroundColor: COLORS.surfaceDeep,
    color: "white",
    fontSize: 15,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  addButton: {
    backgroundColor: COLORS.accent,
    borderRadius: 8,
    paddingHorizontal: 16,
    justifyContent: "center",
  },
  addButtonDisabled: { opacity: 0.4 },
  addButtonText: { color: "white", fontSize: 14, fontWeight: "bold" },
});
