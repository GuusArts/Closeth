import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { Easing, interpolate, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from "react-native-reanimated";
import { colors } from "@/lib/theme";
import type { ClothingItem } from "@/lib/types";
import { Cutout } from "./Cutout";

const W = 176, H = 196;

/** De bewaarde outfit wordt opgevouwen en vliegt naar de stapel. */
export function FlyToStack({ items, from, to, onDone }: { items: ClothingItem[]; from: { x: number; y: number }; to: { x: number; y: number }; onDone: () => void }) {
  const fold = useSharedValue(0), fly = useSharedValue(0);
  useEffect(() => {
    fold.value = withSpring(1, { damping: 13, stiffness: 170 });
    fly.value = withDelay(
      430,
      withSequence(withTiming(1, { duration: 480, easing: Easing.bezier(0.5, -0.15, 0.7, 1) }, (finished) => finished && runOnJS(onDone)())),
    );
  }, [fold, fly, onDone]);
  const style = useAnimatedStyle(() => ({
    opacity: interpolate(fly.value, [0, 0.85, 1], [1, 1, 0]),
    transform: [
      // Eerst omhoog, dan in een boog naar beneden.
      { translateX: (to.x - from.x) * fly.value },
      { translateY: (to.y - from.y) * fly.value ** 2 },
      { rotate: `${interpolate(fly.value, [0, 1], [-3, -16])}deg` },
      { scale: interpolate(fold.value, [0, 1], [1.5, 1]) * interpolate(fly.value, [0, 1], [1, 0.16]) },
    ],
  }));
  const body = items.slice(0, 4);
  return (
    <Animated.View pointerEvents="none" style={[styles.card, { left: from.x - W / 2, top: from.y - H / 2 }, style]}>
      <View style={styles.stitch} />
      {body.map((item, i) => (
        <Cutout key={item.id} item={item} width={78} height={76} style={{ position: "absolute", left: i % 2 ? 90 : 10, top: i < 2 ? 26 : 108 }} />
      ))}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: { position: "absolute", width: W, height: H, borderRadius: 24, backgroundColor: colors.pink, zIndex: 5 },
  stitch: { position: "absolute", top: 12, left: 18, right: 18, borderTopWidth: 2, borderStyle: "dashed", borderColor: colors.ink, opacity: 0.4 },
});
