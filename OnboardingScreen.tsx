import { useRef, useState } from "react";
import {
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { COLORS } from "./fishDisplay";

// A one-time (replayable) intro shown over the whole app on first launch. Four
// swipeable slides covering the core loop: make a tank, stock it, trust the
// compatibility checks, keep it healthy on the Care tab. Dependency-free paging
// (a horizontal paging ScrollView), matching the detail-screen galleries.

type Slide = {
  icon: string;
  title: string;
  body: string;
};

const SLIDES: Slide[] = [
  {
    icon: "🐟",
    title: "Plan your aquarium",
    body: "Design a healthy tank before you buy a single fish — the app checks everything for you as you go.",
  },
  {
    icon: "🪟",
    title: "Start with a tank",
    body: "Add your tank's size and water parameters on the Tanks tab. In a hurry? “Guided setup” builds a tank and a matched starter stocking for you.",
  },
  {
    icon: "✅",
    title: "Stock it safely",
    body: "Browse a thousand-plus fish and plants. As you add them, the app flags size, bioload, aggression and water-parameter mismatches — so surprises don't end up in your tank.",
  },
  {
    icon: "🗓️",
    title: "Keep it healthy",
    body: "Log water tests, set maintenance reminders, and track trends on the Care tab. Favorite species and compare candidates side-by-side any time.",
  },
];

export default function OnboardingScreen({ onDone }: { onDone: () => void }) {
  const width = useWindowDimensions().width;
  const [page, setPage] = useState(0);
  const scrollRef = useRef<ScrollView>(null);
  const isLast = page >= SLIDES.length - 1;

  const onScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) =>
    setPage(Math.round(e.nativeEvent.contentOffset.x / width));

  const next = () => {
    if (isLast) {
      onDone();
      return;
    }
    scrollRef.current?.scrollTo({ x: (page + 1) * width, animated: true });
    setPage(page + 1);
  };

  return (
    <View style={styles.screen}>
      <View style={styles.skipRow}>
        {!isLast && (
          <Pressable onPress={onDone} hitSlop={8}>
            <Text style={styles.skip}>Skip</Text>
          </Pressable>
        )}
      </View>

      <ScrollView
        ref={scrollRef}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onScrollEnd}
        style={styles.pager}
      >
        {SLIDES.map((slide) => (
          <View key={slide.title} style={[styles.slide, { width }]}>
            <Text style={styles.icon}>{slide.icon}</Text>
            <Text style={styles.slideTitle}>{slide.title}</Text>
            <Text style={styles.slideBody}>{slide.body}</Text>
          </View>
        ))}
      </ScrollView>

      <View style={styles.dots}>
        {SLIDES.map((_, i) => (
          <View key={i} style={[styles.dot, i === page && styles.dotActive]} />
        ))}
      </View>

      <Pressable style={styles.button} onPress={next}>
        <Text style={styles.buttonText}>
          {isLast ? "Get started" : "Next"}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.bg,
    paddingTop: 60,
    paddingBottom: 40,
  },
  skipRow: {
    height: 28,
    justifyContent: "center",
    alignItems: "flex-end",
    paddingHorizontal: 20,
  },
  skip: {
    color: COLORS.muted,
    fontSize: 15,
    fontWeight: "600",
  },
  pager: {
    flex: 1,
  },
  slide: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 36,
  },
  icon: {
    fontSize: 72,
    marginBottom: 28,
  },
  slideTitle: {
    color: "white",
    fontSize: 26,
    fontWeight: "bold",
    textAlign: "center",
    marginBottom: 14,
  },
  slideBody: {
    color: COLORS.soft,
    fontSize: 16,
    lineHeight: 24,
    textAlign: "center",
  },
  dots: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 8,
    marginVertical: 24,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.surface,
  },
  dotActive: {
    backgroundColor: COLORS.accent,
    width: 22,
  },
  button: {
    marginHorizontal: 20,
    backgroundColor: COLORS.accent,
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: "center",
  },
  buttonText: {
    color: "white",
    fontSize: 17,
    fontWeight: "bold",
  },
});
