import { Pressable, StyleSheet, Text, View } from "react-native";
import { FISH_BY_ID } from "./fishData";
import { FISH_THUMBS } from "./fishImages.generated";
import { FishImage } from "./FishImage";
import { useCompare } from "./CompareContext";
import { useNav } from "./NavContext";
import { COLORS } from "./fishDisplay";

// A floating bar that surfaces the current comparison selection above the tab
// bar. Appears once at least one fish is picked; the "Compare" action is enabled
// at two or more. Rendered by App over the list tabs (detail overlays cover it).
export function CompareBar() {
  const { ids, remove, clear, count } = useCompare();
  const { openCompare } = useNav();
  if (count === 0) return null;

  return (
    <View style={styles.bar}>
      <View style={styles.thumbs}>
        {ids.map((id) => {
          const fish = FISH_BY_ID.get(id);
          if (!fish) return null;
          return (
            <Pressable
              key={id}
              style={styles.thumbWrap}
              onPress={() => remove(id)}
              hitSlop={6}
              accessibilityLabel={`Remove ${fish.commonName} from comparison`}
            >
              <FishImage
                source={FISH_THUMBS[id] ?? fish.images?.[0]}
                style={styles.thumb}
              />
              <View style={styles.thumbX}>
                <Text style={styles.thumbXText}>✕</Text>
              </View>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.actions}>
        <Pressable onPress={clear} hitSlop={8}>
          <Text style={styles.clear}>Clear</Text>
        </Pressable>
        <Pressable
          style={[styles.button, count < 2 && styles.buttonDisabled]}
          disabled={count < 2}
          onPress={openCompare}
        >
          <Text style={styles.buttonText}>
            {count < 2 ? "Add 1 more" : `Compare (${count})`}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: "absolute",
    left: 12,
    right: 12,
    bottom: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: COLORS.surfaceDeep,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.chipBorder,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  thumbs: {
    flexDirection: "row",
    gap: 6,
  },
  thumbWrap: {
    width: 40,
    height: 40,
  },
  thumb: {
    width: 40,
    height: 40,
    borderRadius: 8,
  },
  thumbX: {
    position: "absolute",
    top: -6,
    right: -6,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: COLORS.bgDeep,
    borderWidth: 1,
    borderColor: COLORS.chipBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  thumbXText: {
    color: COLORS.soft,
    fontSize: 10,
    fontWeight: "bold",
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  clear: {
    color: COLORS.muted,
    fontSize: 14,
    fontWeight: "600",
  },
  button: {
    backgroundColor: COLORS.accent,
    borderRadius: 10,
    paddingVertical: 9,
    paddingHorizontal: 16,
  },
  buttonDisabled: {
    backgroundColor: COLORS.surface,
  },
  buttonText: {
    color: "white",
    fontSize: 14,
    fontWeight: "bold",
  },
});
