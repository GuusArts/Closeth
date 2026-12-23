import { useEffect } from "react";
import { StyleSheet } from "react-native";
import Animated, { Easing, interpolate, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from "react-native-reanimated";
import { colors, radius } from "@/lib/theme";
import type { ClothingItem } from "@/lib/types";
import { MiniLook } from "./MiniLook";

const W = 180, H = 238;

/** De bewaarde outfit wordt een kaart en vliegt naar Outfits. */
export function FlyToOutfits({ items, from, to, onDone }: { items: ClothingItem[]; from: { x: number; y: number }; to: { x: number; y: number }; onDone: () => void }) {
  const form = useSharedValue(0), fly = useSharedValue(0);
  useEffect(() => {
    form.set(withSpring(1, { damping: 14, stiffness: 180, mass: 1 }));
    fly.set(
      withDelay(
        460,
        withSequence(withTiming(1, { duration: 480, easing: Easing.bezier(0.5, -0.15, 0.7, 1) }, (finished) => finished && runOnJS(onDone)())),
      ),
    );
  }, [form, fly, onDone]);
  const style = useAnimatedStyle(() => ({
    opacity: Math.min(form.value * 2, interpolate(fly.value, [0, 0.85, 1], [1, 1, 0])),
    transform: [
      // Eerst omhoog, dan in een boog naar beneden.
      { translateX: (to.x - from.x) * fly.value },
      { translateY: (to.y - from.y) * fly.value ** 2 },
      { scale: interpolate(form.value, [0, 1], [1.35, 1]) * interpolate(fly.value, [0, 1], [1, 0.14]) },
    ],
  }));
  return (
    <Animated.View style={[styles.card, { left: from.x - W / 2, top: from.y - H / 2 }, style]}>
      <MiniLook items={items} width={W - 16} height={H - 16} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    position: "absolute",
    width: W,
    height: H,
    borderRadius: radius.card,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    boxShadow: "0 18px 48px rgba(17,17,17,0.22)",
    pointerEvents: "none",
    zIndex: 5,
  },
});
