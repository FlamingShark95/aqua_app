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
import { TrendChart } from "./TrendChart";
import { WaterChangeCalculator } from "./WaterChangeCalculator";
import { COLORS } from "./fishDisplay";
import {
  dueLabel,
  formatClock,
  formatShortDate,
  latestValue,
  parameterSeries,
  ParameterKey,
  PARAMETERS,
  PRESET_TASKS,
  rangeStatus,
  RangeStatus,
  Reading,
  sortByUrgency,
  taskStatus,
  TaskUrgency,
} from "./maintenance";
import {
  formatTemp,
  parseNum as num,
  tempToCelsius,
  tempValue,
  unitLabels,
} from "./units";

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

// Format one parameter's value for display, honouring the temp unit setting.
// Non-temp parameters are unit-agnostic numbers with the metadata suffix.
function formatParam(
  key: ParameterKey,
  value: number,
  system: "metric" | "imperial"
): string {
  const meta = PARAMETERS.find((p) => p.key === key)!;
  if (key === "tempC") return formatTemp(value, system);
  const n = value.toFixed(meta.decimals);
  return meta.unit ? `${n} ${meta.unit}` : n;
}

// A compact one-line summary of everything recorded in one reading.
function summarizeReading(r: Reading, system: "metric" | "imperial"): string {
  const short: Record<ParameterKey, string> = {
    tempC: "T",
    ph: "pH",
    ammonia: "NH₃",
    nitrite: "NO₂",
    nitrate: "NO₃",
    gh: "GH",
    kh: "KH",
    tds: "TDS",
  };
  const parts: string[] = [];
  for (const p of PARAMETERS) {
    const v = r[p.key];
    if (typeof v === "number") {
      parts.push(
        p.key === "tempC"
          ? formatTemp(v, system)
          : `${short[p.key]} ${v.toFixed(p.decimals)}`
      );
    }
  }
  return parts.join(" · ");
}

export default function TankMaintenanceScreen({
  tankId,
  onBack,
}: {
  tankId: string;
  onBack: () => void;
}) {
  const { tanks } = useTanks();
  const { system } = useUnits();
  const {
    forTank,
    supplies,
    addReading,
    deleteReading,
    addTask,
    updateTask,
    deleteTask,
    completeTask,
    addJournalEntry,
    deleteJournalEntry,
  } = useMaintenance();

  const tank = tanks.find((t) => t.id === tankId) ?? null;
  const tm = forTank(tankId);
  const now = Date.now();
  const labels = unitLabels(system);

  // --- Reading form state (strings in the active unit system) ---
  const [vals, setVals] = useState<Partial<Record<ParameterKey, string>>>({});
  const [note, setNote] = useState("");
  const setVal = (key: ParameterKey, v: string) =>
    setVals((prev) => ({ ...prev, [key]: v }));

  function saveReading() {
    const reading: Record<string, number | string> = {};
    for (const p of PARAMETERS) {
      const raw = vals[p.key]?.trim();
      if (!raw) continue;
      reading[p.key] =
        p.key === "tempC" ? tempToCelsius(num(raw), system) : num(raw);
    }
    const trimmedNote = note.trim();
    if (trimmedNote) reading.note = trimmedNote;
    if (Object.keys(reading).length === 0) return; // nothing to save
    addReading(tankId, reading as Partial<Reading>);
    setVals({});
    setNote("");
  }

  // --- Custom task form state ---
  const [taskName, setTaskName] = useState("");
  const [taskInterval, setTaskInterval] = useState("");
  function addCustomTask() {
    const name = taskName.trim();
    const days = Math.round(num(taskInterval));
    if (!name || days <= 0) return;
    addTask(tankId, {
      name,
      intervalDays: days,
      lastDoneAt: null,
      enabled: true,
      kind: "task",
    });
    setTaskName("");
    setTaskInterval("");
  }

  const presetsToOffer = PRESET_TASKS.filter(
    (p) => !tm.tasks.some((t) => t.name === p.name)
  );

  // --- Journal form state ---
  const [journalText, setJournalText] = useState("");

  const sortedTasks = sortByUrgency(tm.tasks, now);
  const recentReadings = [...tm.readings].sort((a, b) => b.at - a.at);
  const recentJournal = [...tm.journal].sort((a, b) => b.at - a.at);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Pressable style={styles.backButton} onPress={onBack} hitSlop={8}>
        <Text style={styles.backChevron}>‹</Text>
      </Pressable>

      <Text style={styles.title}>{tank?.name || "Tank"}</Text>
      <Text style={styles.subtitle}>Maintenance & tracking</Text>

      {/* ---------------------------------------------------------------- */}
      {/* Tasks */}
      {/* ---------------------------------------------------------------- */}
      <Text style={styles.sectionTitle}>Tasks</Text>
      <View style={styles.card}>
        {sortedTasks.length === 0 && (
          <Text style={styles.empty}>No tasks yet — add one below.</Text>
        )}
        {sortedTasks.map((task) => {
          const status = taskStatus(task, now);
          const color = URGENCY_COLOR[status.urgency];
          const linkedSupply = supplies.find((s) => s.id === task.supplyId);
          return (
            <View key={task.id} style={styles.taskRow}>
              <View style={styles.taskInfo}>
                <Text style={styles.taskName}>{task.name}</Text>
                <Text style={styles.taskMeta}>
                  every {task.intervalDays}d
                  {task.kind === "dose" && task.doseAmount
                    ? ` · ${task.doseAmount}`
                    : ""}
                  {linkedSupply ? ` · ${linkedSupply.name}` : ""}
                </Text>
                {task.kind === "dose" && supplies.length > 0 && (
                  <View style={styles.supplyChipRow}>
                    {supplies.map((s) => {
                      const on = s.id === task.supplyId;
                      return (
                        <Pressable
                          key={s.id}
                          style={[styles.miniChip, on && styles.miniChipOn]}
                          onPress={() =>
                            updateTask(tankId, task.id, {
                              supplyId: on ? undefined : s.id,
                            })
                          }
                        >
                          <Text
                            style={[
                              styles.miniChipText,
                              on && styles.miniChipTextOn,
                            ]}
                          >
                            {s.name}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                )}
              </View>
              <View style={styles.taskActions}>
                <Text style={[styles.dueBadge, { color }]}>
                  {dueLabel(status)}
                </Text>
                <Pressable
                  style={styles.doneButton}
                  onPress={() => completeTask(tankId, task.id)}
                  hitSlop={6}
                >
                  <Text style={styles.doneButtonText}>Done</Text>
                </Pressable>
                <Pressable
                  onPress={() => deleteTask(tankId, task.id)}
                  hitSlop={6}
                >
                  <Text style={styles.removeX}>✕</Text>
                </Pressable>
              </View>
            </View>
          );
        })}

        {presetsToOffer.length > 0 && (
          <>
            <Text style={styles.fieldLabel}>Add a preset</Text>
            <View style={styles.chipRow}>
              {presetsToOffer.map((p) => (
                <Pressable
                  key={p.name}
                  style={styles.chip}
                  onPress={() =>
                    addTask(tankId, {
                      name: p.name,
                      intervalDays: p.intervalDays,
                      lastDoneAt: null,
                      enabled: true,
                      kind: p.kind,
                    })
                  }
                >
                  <Text style={styles.chipText}>
                    + {p.name} ({p.intervalDays}d)
                  </Text>
                </Pressable>
              ))}
            </View>
          </>
        )}

        <Text style={styles.fieldLabel}>Add a custom task</Text>
        <View style={styles.formRow}>
          <TextInput
            style={[styles.input, { flex: 2 }]}
            placeholder="Task name"
            placeholderTextColor={COLORS.placeholder}
            value={taskName}
            onChangeText={setTaskName}
          />
          <TextInput
            style={[styles.input, { flex: 1 }]}
            placeholder="Days"
            placeholderTextColor={COLORS.placeholder}
            keyboardType="numeric"
            value={taskInterval}
            onChangeText={setTaskInterval}
          />
          <Pressable
            style={[
              styles.addButton,
              (!taskName.trim() || num(taskInterval) <= 0) &&
                styles.addButtonDisabled,
            ]}
            disabled={!taskName.trim() || num(taskInterval) <= 0}
            onPress={addCustomTask}
          >
            <Text style={styles.addButtonText}>Add</Text>
          </Pressable>
        </View>
      </View>

      {/* ---------------------------------------------------------------- */}
      {/* Log a reading */}
      {/* ---------------------------------------------------------------- */}
      <Text style={styles.sectionTitle}>Log a water test</Text>
      <View style={styles.card}>
        <View style={styles.paramGrid}>
          {PARAMETERS.map((p) => (
            <View key={p.key} style={styles.paramCell}>
              <Text style={styles.paramLabel}>
                {p.label}
                {p.key === "tempC"
                  ? ` (${labels.temp})`
                  : p.unit
                  ? ` (${p.unit})`
                  : ""}
              </Text>
              <TextInput
                style={styles.paramInput}
                placeholder="—"
                placeholderTextColor={COLORS.placeholder}
                keyboardType="numeric"
                value={vals[p.key] ?? ""}
                onChangeText={(t) => setVal(p.key, t)}
              />
            </View>
          ))}
        </View>
        <TextInput
          style={[styles.input, { marginTop: 8 }]}
          placeholder="Note (optional)"
          placeholderTextColor={COLORS.placeholder}
          value={note}
          onChangeText={setNote}
        />
        <Pressable style={styles.saveButton} onPress={saveReading}>
          <Text style={styles.saveButtonText}>Save reading</Text>
        </Pressable>
      </View>

      {/* ---------------------------------------------------------------- */}
      {/* Trends */}
      {/* ---------------------------------------------------------------- */}
      <Text style={styles.sectionTitle}>Trends</Text>
      {tm.readings.length === 0 ? (
        <Text style={styles.empty}>
          No readings yet — log a water test to start tracking trends.
        </Text>
      ) : (
        PARAMETERS.map((p) => {
          const series = parameterSeries(tm.readings, p.key);
          if (series.length === 0) return null;
          const latest = latestValue(tm.readings, p.key)!;
          const color = STATUS_COLOR[rangeStatus(p.key, latest)];
          // Target from the tank's own set value, where the tank tracks one.
          const target =
            p.key === "tempC" && tank
              ? `target ${formatTemp(tank.tempC, system)}`
              : p.key === "ph" && tank
              ? `target pH ${tank.ph}`
              : "";
          return (
            <View key={p.key} style={styles.card}>
              <View style={styles.trendHeader}>
                <Text style={styles.trendLabel}>{p.label}</Text>
                <Text style={[styles.trendLatest, { color }]}>
                  {formatParam(p.key, latest, system)}
                </Text>
              </View>
              {target ? <Text style={styles.trendTarget}>{target}</Text> : null}
              <TrendChart points={series} paramKey={p.key} />
            </View>
          );
        })
      )}

      {/* ---------------------------------------------------------------- */}
      {/* Water change calculator */}
      {/* ---------------------------------------------------------------- */}
      {tank && (
        <>
          <Text style={styles.sectionTitle}>Water change</Text>
          <WaterChangeCalculator
            tankVolumeL={tank.volumeL}
            initialCurrent={latestValue(tm.readings, "nitrate")}
          />
        </>
      )}

      {/* ---------------------------------------------------------------- */}
      {/* Reading history */}
      {/* ---------------------------------------------------------------- */}
      {recentReadings.length > 0 && (
        <>
          <Text style={styles.sectionTitle}>Reading history</Text>
          <View style={styles.card}>
            {recentReadings.map((r) => (
              <View key={r.id} style={styles.logRow}>
                <View style={styles.logInfo}>
                  <Text style={styles.logWhen}>
                    {formatShortDate(r.at)} · {formatClock(r.at)}
                  </Text>
                  <Text style={styles.logSummary}>
                    {summarizeReading(r, system) || "—"}
                  </Text>
                  {r.note ? <Text style={styles.logNote}>{r.note}</Text> : null}
                </View>
                <Pressable
                  onPress={() => deleteReading(tankId, r.id)}
                  hitSlop={6}
                >
                  <Text style={styles.removeX}>✕</Text>
                </Pressable>
              </View>
            ))}
          </View>
        </>
      )}

      {/* ---------------------------------------------------------------- */}
      {/* Journal */}
      {/* ---------------------------------------------------------------- */}
      <Text style={styles.sectionTitle}>Journal</Text>
      <View style={styles.card}>
        <View style={styles.formRow}>
          <TextInput
            style={[styles.input, { flex: 1 }]}
            placeholder="What did you do?"
            placeholderTextColor={COLORS.placeholder}
            value={journalText}
            onChangeText={setJournalText}
          />
          <Pressable
            style={[
              styles.addButton,
              !journalText.trim() && styles.addButtonDisabled,
            ]}
            disabled={!journalText.trim()}
            onPress={() => {
              addJournalEntry(tankId, journalText);
              setJournalText("");
            }}
          >
            <Text style={styles.addButtonText}>Add</Text>
          </Pressable>
        </View>
        {recentJournal.length === 0 ? (
          <Text style={[styles.empty, { marginTop: 10 }]}>
            No journal entries yet.
          </Text>
        ) : (
          recentJournal.map((e) => (
            <View key={e.id} style={styles.logRow}>
              <View style={styles.logInfo}>
                <Text style={styles.logWhen}>
                  {formatShortDate(e.at)} · {formatClock(e.at)}
                  {e.taskId ? "  ·  auto" : ""}
                </Text>
                <Text style={styles.logSummary}>{e.text}</Text>
              </View>
              <Pressable
                onPress={() => deleteJournalEntry(tankId, e.id)}
                hitSlop={6}
              >
                <Text style={styles.removeX}>✕</Text>
              </Pressable>
            </View>
          ))
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
  content: { paddingTop: 60, paddingHorizontal: 20, paddingBottom: 60 },
  backButton: {
    width: 40,
    height: 40,
    justifyContent: "center",
    marginBottom: 4,
  },
  backChevron: { color: COLORS.link, fontSize: 34, fontWeight: "bold" },
  title: { fontSize: 26, fontWeight: "bold", color: "white" },
  subtitle: { color: COLORS.muted, fontSize: 14, marginTop: 2, marginBottom: 8 },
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

  // Tasks
  taskRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.divider,
  },
  taskInfo: { flex: 1, marginRight: 10 },
  taskName: { color: "white", fontSize: 15, fontWeight: "600" },
  taskMeta: { color: COLORS.muted, fontSize: 12, marginTop: 2 },
  taskActions: { flexDirection: "row", alignItems: "center", gap: 10 },
  dueBadge: { fontSize: 12, fontWeight: "bold" },
  doneButton: {
    backgroundColor: COLORS.accent,
    borderRadius: 8,
    paddingVertical: 5,
    paddingHorizontal: 10,
  },
  doneButtonText: { color: "white", fontSize: 12, fontWeight: "bold" },
  removeX: { color: COLORS.danger, fontSize: 15, fontWeight: "bold" },
  supplyChipRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 },
  miniChip: {
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.chipBorder,
  },
  miniChipOn: { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
  miniChipText: { color: COLORS.muted, fontSize: 11, fontWeight: "600" },
  miniChipTextOn: { color: "white" },

  fieldLabel: {
    color: COLORS.muted,
    fontSize: 13,
    fontWeight: "bold",
    marginTop: 14,
    marginBottom: 8,
  },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.chipBorder,
  },
  chipText: { color: COLORS.soft, fontSize: 13, fontWeight: "600" },
  formRow: { flexDirection: "row", gap: 8, alignItems: "stretch" },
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

  // Reading form
  paramGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  paramCell: { width: "31%", flexGrow: 1 },
  paramLabel: { color: COLORS.muted, fontSize: 11, marginBottom: 4 },
  paramInput: {
    backgroundColor: COLORS.surfaceDeep,
    color: "white",
    fontSize: 15,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 8,
  },
  saveButton: {
    marginTop: 12,
    backgroundColor: COLORS.accent,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
  },
  saveButtonText: { color: "white", fontSize: 15, fontWeight: "bold" },

  // Trends
  trendHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 4,
  },
  trendLabel: { color: "white", fontSize: 15, fontWeight: "600" },
  trendLatest: { fontSize: 15, fontWeight: "bold" },
  trendTarget: { color: COLORS.muted, fontSize: 12, marginBottom: 8 },

  // Log rows (readings + journal)
  logRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.divider,
  },
  logInfo: { flex: 1, marginRight: 10 },
  logWhen: { color: COLORS.muted, fontSize: 12, fontWeight: "600" },
  logSummary: { color: COLORS.text, fontSize: 14, marginTop: 2 },
  logNote: { color: COLORS.soft, fontSize: 13, fontStyle: "italic", marginTop: 2 },
});
