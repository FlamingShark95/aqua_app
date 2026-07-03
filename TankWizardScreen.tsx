import { useMemo, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  AVAILABLE_FISH,
  FISH_BY_ID,
  LightLevel,
  StockEntry,
  Tank,
} from "./fishData";
import { FISH_THUMBS } from "./fishImages.generated";
import { FishImage } from "./FishImage";
import { Counter } from "./Counter";
import { useTanks } from "./TankContext";
import { useUnits } from "./UnitContext";
import { COLORS } from "./fishDisplay";
import { generateStocking, STOCKING_THEMES, StockingTheme } from "./stocking";
import { netBioloadL, resolveStock } from "./rules";
import {
  formatLength,
  formatVolume,
  lengthToCm,
  parseNum as num,
  tempToCelsius,
  tempValue,
  unitLabels,
  volumeToLitres,
  volumeValue,
} from "./units";

// Common tank sizes (litres) offered as quick-pick chips in step 1.
const VOLUME_PRESETS = [40, 75, 120, 200];

type Step = 1 | 2 | 3;

export default function TankWizardScreen({ onBack }: { onBack: () => void }) {
  const { createTank } = useTanks();
  const { system } = useUnits();
  const labels = unitLabels(system);

  const [step, setStep] = useState<Step>(1);

  // Step 1 — basics (strings in the active unit system; temp/pH pre-filled with
  // sensible tropical defaults so generation works even if left untouched).
  const [name, setName] = useState("");
  const [volume, setVolume] = useState("");
  const [length, setLength] = useState("");
  const [width, setWidth] = useState("");
  const [temp, setTemp] = useState(tempValue(25, system));
  const [ph, setPh] = useState("7.0");
  const [lightLevel, setLightLevel] = useState<LightLevel>("medium");

  // Step 2 — chosen theme. Step 3 — the generated (then editable) stock.
  const [themeId, setThemeId] = useState<string | null>(null);
  const [stock, setStock] = useState<StockEntry[]>([]);

  const basicsValid =
    name.trim() !== "" &&
    num(volume) > 0 &&
    num(length) > 0 &&
    num(width) > 0;

  // The tank as-configured, in canonical metric — used for generation and the
  // bioload meter. Rebuilt from the raw fields on each render.
  const previewTank: Tank = useMemo(
    () => ({
      id: "preview",
      name: name.trim() || "New tank",
      volumeL: volumeToLitres(num(volume), system),
      lengthCm: lengthToCm(num(length), system),
      widthCm: lengthToCm(num(width), system),
      tempC: tempToCelsius(num(temp), system),
      ph: num(ph),
      lightLevel,
      co2: false,
      stock,
      plants: [],
    }),
    [name, volume, length, width, temp, ph, lightLevel, stock, system]
  );

  const groups = useMemo(
    () => resolveStock(stock, FISH_BY_ID),
    [stock]
  );
  const totalFish = groups.reduce((s, g) => s + g.count, 0);
  const pct =
    previewTank.volumeL > 0
      ? Math.round(
          (netBioloadL(groups, [], previewTank.volumeL) / previewTank.volumeL) *
            100
        )
      : 0;
  const meterColor =
    pct > 100 ? COLORS.red : pct > 85 ? COLORS.yellow : COLORS.green;

  const runGenerate = (theme: StockingTheme) => {
    setThemeId(theme.id);
    setStock(generateStocking(previewTank, theme, AVAILABLE_FISH));
    setStep(3);
  };

  const addOne = (speciesId: string) =>
    setStock((prev) =>
      prev.map((e) =>
        e.speciesId === speciesId ? { ...e, count: e.count + 1 } : e
      )
    );
  const removeOne = (speciesId: string) =>
    setStock((prev) =>
      prev.flatMap((e) =>
        e.speciesId === speciesId
          ? e.count > 1
            ? [{ ...e, count: e.count - 1 }]
            : []
          : [e]
      )
    );

  const handleCreate = () => {
    const { id: _id, stock: _s, plants: _p, ...props } = previewTank;
    createTank(props, stock);
    onBack();
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Pressable style={styles.backButton} onPress={onBack} hitSlop={8}>
        <Text style={styles.backChevron}>‹</Text>
      </Pressable>

      <Text style={styles.title}>Guided setup</Text>
      <Text style={styles.stepLabel}>Step {step} of 3</Text>

      {step === 1 && (
        <>
          <Text style={styles.sectionTitle}>Tank basics</Text>
          <TextInput
            style={styles.input}
            placeholder="Name (e.g. Living room 75 L)"
            placeholderTextColor={COLORS.placeholder}
            value={name}
            onChangeText={setName}
          />
          <Text style={styles.fieldLabel}>Common sizes</Text>
          <View style={styles.chipRow}>
            {VOLUME_PRESETS.map((l) => (
              <Pressable
                key={l}
                style={styles.chip}
                onPress={() => setVolume(volumeValue(l, system))}
              >
                <Text style={styles.chipText}>{formatVolume(l, system)}</Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.formRow}>
            <TextInput
              style={[styles.input, styles.inputHalf]}
              placeholder={`Volume (${labels.volume})`}
              placeholderTextColor={COLORS.placeholder}
              keyboardType="numeric"
              value={volume}
              onChangeText={setVolume}
            />
            <TextInput
              style={[styles.input, styles.inputHalf]}
              placeholder="pH"
              placeholderTextColor={COLORS.placeholder}
              keyboardType="numeric"
              value={ph}
              onChangeText={setPh}
            />
          </View>
          <View style={styles.formRow}>
            <TextInput
              style={[styles.input, styles.inputHalf]}
              placeholder={`Length (${labels.length})`}
              placeholderTextColor={COLORS.placeholder}
              keyboardType="numeric"
              value={length}
              onChangeText={setLength}
            />
            <TextInput
              style={[styles.input, styles.inputHalf]}
              placeholder={`Width (${labels.length})`}
              placeholderTextColor={COLORS.placeholder}
              keyboardType="numeric"
              value={width}
              onChangeText={setWidth}
            />
          </View>
          <TextInput
            style={styles.input}
            placeholder={`Temperature (${labels.temp})`}
            placeholderTextColor={COLORS.placeholder}
            keyboardType="numeric"
            value={temp}
            onChangeText={setTemp}
          />
          <View style={styles.lightRow}>
            <Text style={styles.lightLabel}>Light</Text>
            {(["low", "medium", "high"] as LightLevel[]).map((level) => {
              const sel = lightLevel === level;
              return (
                <Pressable
                  key={level}
                  style={[styles.chip, sel && styles.chipActive]}
                  onPress={() => setLightLevel(level)}
                >
                  <Text style={[styles.chipText, sel && styles.chipTextActive]}>
                    {level}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Pressable
            style={[styles.primaryButton, !basicsValid && styles.buttonDisabled]}
            disabled={!basicsValid}
            onPress={() => setStep(2)}
          >
            <Text style={styles.primaryButtonText}>Choose a theme</Text>
          </Pressable>
        </>
      )}

      {step === 2 && (
        <>
          <Text style={styles.sectionTitle}>Pick a stocking theme</Text>
          {STOCKING_THEMES.map((theme) => (
            <Pressable
              key={theme.id}
              style={styles.themeCard}
              onPress={() => runGenerate(theme)}
            >
              <Text style={styles.themeName}>{theme.label}</Text>
              <Text style={styles.themeDesc}>{theme.description}</Text>
            </Pressable>
          ))}
          <Pressable style={styles.secondaryButton} onPress={() => setStep(1)}>
            <Text style={styles.secondaryButtonText}>Back</Text>
          </Pressable>
        </>
      )}

      {step === 3 && (
        <>
          <Text style={styles.sectionTitle}>Suggested stocking</Text>

          {groups.length === 0 ? (
            <Text style={styles.empty}>
              No fish fit this tank under that theme. Try a bigger tank, a
              different theme, or add fish manually after creating it.
            </Text>
          ) : (
            <>
              <Text style={styles.summary}>
                {totalFish} fish · {groups.length} species
              </Text>
              <View style={styles.meterTrack}>
                <View
                  style={[
                    styles.meterFill,
                    { width: `${Math.min(100, pct)}%`, backgroundColor: meterColor },
                  ]}
                />
              </View>
              <Text style={styles.meterLabel}>{pct}% stocked</Text>

              {groups.map((g) => (
                <View key={g.fish.id} style={styles.stockRow}>
                  <FishImage
                    source={FISH_THUMBS[g.fish.id] ?? g.fish.images?.[0]}
                    style={styles.thumb}
                  />
                  <View style={styles.stockInfo}>
                    <Text style={styles.stockName}>{g.fish.commonName}</Text>
                    <Text style={styles.stockMeta}>
                      {formatLength(g.fish.adultSizeCm, system)}
                    </Text>
                  </View>
                  <Counter
                    count={g.count}
                    onAdd={() => addOne(g.fish.id)}
                    onRemove={() => removeOne(g.fish.id)}
                  />
                </View>
              ))}
            </>
          )}

          <Text style={styles.hint}>
            You can fine-tune counts here, then add or remove species from the
            Fish tab any time.
          </Text>

          <Pressable style={styles.primaryButton} onPress={handleCreate}>
            <Text style={styles.primaryButtonText}>
              Create tank{totalFish > 0 ? ` with ${totalFish} fish` : ""}
            </Text>
          </Pressable>
          <Pressable style={styles.secondaryButton} onPress={() => setStep(2)}>
            <Text style={styles.secondaryButtonText}>Back to themes</Text>
          </Pressable>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
  content: { paddingTop: 60, paddingHorizontal: 20, paddingBottom: 60 },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.surface,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  backChevron: { color: "white", fontSize: 26, lineHeight: 28, marginTop: -2 },
  title: { fontSize: 26, fontWeight: "bold", color: "white" },
  stepLabel: { color: COLORS.accent, fontSize: 13, fontWeight: "bold", marginTop: 2 },
  sectionTitle: {
    color: COLORS.muted,
    fontSize: 13,
    fontWeight: "bold",
    letterSpacing: 1,
    textTransform: "uppercase",
    marginTop: 18,
    marginBottom: 10,
  },
  fieldLabel: {
    color: COLORS.muted,
    fontSize: 13,
    fontWeight: "bold",
    marginBottom: 8,
  },
  input: {
    backgroundColor: COLORS.surface,
    color: "white",
    fontSize: 16,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 10,
    marginBottom: 8,
  },
  formRow: { flexDirection: "row", gap: 8 },
  inputHalf: { flex: 1 },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 10 },
  chip: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.chipBorder,
  },
  chipActive: { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
  chipText: { color: COLORS.muted, fontSize: 13, fontWeight: "600" },
  chipTextActive: { color: "white" },
  lightRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 8,
    marginTop: 2,
  },
  lightLabel: {
    color: COLORS.muted,
    fontSize: 13,
    fontWeight: "bold",
    marginRight: 2,
  },
  themeCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 12,
    padding: 16,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: COLORS.chipBorder,
  },
  themeName: { color: "white", fontSize: 17, fontWeight: "bold" },
  themeDesc: { color: COLORS.soft, fontSize: 14, marginTop: 4, lineHeight: 20 },
  empty: {
    color: COLORS.placeholder,
    fontSize: 15,
    fontStyle: "italic",
    lineHeight: 22,
  },
  summary: {
    color: COLORS.soft,
    fontSize: 14,
    fontWeight: "600",
    marginBottom: 6,
  },
  meterTrack: {
    height: 8,
    backgroundColor: COLORS.surfaceDeep,
    borderRadius: 4,
    overflow: "hidden",
  },
  meterFill: { height: "100%", borderRadius: 4 },
  meterLabel: { color: COLORS.muted, fontSize: 12, marginTop: 4, marginBottom: 8 },
  stockRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.divider,
  },
  thumb: { width: 46, height: 46, borderRadius: 10, marginRight: 10 },
  stockInfo: { flex: 1 },
  stockName: { color: "white", fontSize: 15, fontWeight: "600" },
  stockMeta: { color: COLORS.muted, fontSize: 13, marginTop: 2 },
  hint: {
    color: COLORS.muted,
    fontSize: 13,
    fontStyle: "italic",
    marginTop: 14,
    marginBottom: 8,
    lineHeight: 19,
  },
  primaryButton: {
    marginTop: 12,
    backgroundColor: COLORS.accent,
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: "center",
  },
  primaryButtonText: { color: "white", fontSize: 16, fontWeight: "bold" },
  buttonDisabled: { opacity: 0.4 },
  secondaryButton: {
    marginTop: 10,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
  },
  secondaryButtonText: { color: COLORS.link, fontSize: 15, fontWeight: "bold" },
});
