import { useState } from "react";
import { LayoutChangeEvent, StyleSheet, View } from "react-native";
import {
  normalizeSeries,
  ParameterKey,
  rangeStatus,
  SeriesPoint,
} from "./maintenance";
import { COLORS } from "./fishDisplay";

// A dependency-free sparkline for one water parameter over time. No SVG / chart
// library — points are absolutely-positioned dots and the connecting line is a
// row of thin rotated Views (one per gap). The vertical axis is normalized to
// the data's own min→max (via the tested normalizeSeries), so the chart shows
// the *shape* of the trend; each dot is coloured by rangeStatus so health reads
// off the colour rather than an axis. The parent renders the numeric summary.

const DOT = 7; // dot diameter, px
const STATUS_COLOR: Record<ReturnType<typeof rangeStatus>, string> = {
  good: COLORS.green,
  warn: COLORS.yellow,
  bad: COLORS.red,
};

// One connecting segment between two normalized points, drawn as a 2px-tall bar
// rotated to the angle between them. `a`/`b` are pixel coordinates.
function Segment({
  a,
  b,
}: {
  a: { x: number; y: number };
  b: { x: number; y: number };
}) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  const angle = Math.atan2(dy, dx); // radians
  // Lay the bar along the midpoint and rotate about its center (RN's default
  // transform origin), so no transformOrigin support is needed.
  const midX = (a.x + b.x) / 2;
  const midY = (a.y + b.y) / 2;
  return (
    <View
      pointerEvents="none"
      style={[
        styles.segment,
        {
          width: length,
          left: midX - length / 2,
          top: midY - 1, // center the 2px-tall bar on the midpoint
          transform: [{ rotateZ: `${angle}rad` }],
        },
      ]}
    />
  );
}

export function TrendChart({
  points,
  paramKey,
  height = 88,
}: {
  points: SeriesPoint[];
  paramKey: ParameterKey;
  height?: number;
}) {
  // Width is only known after layout; segments/dots need pixel positions.
  const [width, setWidth] = useState(0);
  const onLayout = (e: LayoutChangeEvent) =>
    setWidth(e.nativeEvent.layout.width);

  const norm = normalizeSeries(points);
  // Pixel coordinates: x across the width, y flipped (normalized 1 = top).
  const px = norm.map((p) => ({
    x: p.x * Math.max(0, width - DOT) + DOT / 2,
    y: (1 - p.y) * (height - DOT) + DOT / 2,
    value: p.value,
  }));

  return (
    <View style={[styles.chart, { height }]} onLayout={onLayout}>
      {width > 0 &&
        px.map((p, i) =>
          i === 0 ? null : (
            <Segment key={`seg-${i}`} a={px[i - 1]} b={p} />
          )
        )}
      {width > 0 &&
        px.map((p, i) => (
          <View
            key={`dot-${i}`}
            style={[
              styles.dot,
              {
                left: p.x - DOT / 2,
                top: p.y - DOT / 2,
                backgroundColor: STATUS_COLOR[rangeStatus(paramKey, p.value)],
              },
            ]}
          />
        ))}
    </View>
  );
}

const styles = StyleSheet.create({
  chart: {
    width: "100%",
    backgroundColor: COLORS.surfaceDeep,
    borderRadius: 8,
    overflow: "hidden",
    position: "relative",
  },
  segment: {
    position: "absolute",
    height: 2,
    borderRadius: 1,
    backgroundColor: COLORS.chipBorder,
  },
  dot: {
    position: "absolute",
    width: DOT,
    height: DOT,
    borderRadius: DOT / 2,
  },
});
