import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withSpring, withTiming } from "react-native-reanimated";
import { colors, fonts } from "@/lib/theme";

export const SCORE_DOT = 60;

/** Telt soepel van het vorige getal naar het nieuwe. */
function useCount(target: number | undefined, still: boolean): number | undefined {
  const [shown, setShown] = useState(target);
  const now = useRef(target ?? 0);
  useEffect(() => {
    if (target === undefined) return;
    const from = now.current, start = Date.now(), length = still ? 1 : 520;
    let frame = requestAnimationFrame(function step() {
      const k = Math.min(1, (Date.now() - start) / length);
      now.current = Math.round(from + (target - from) * (1 - (1 - k) ** 3));
      setShown(now.current);
      if (k < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [target, still]);
  return target === undefined ? undefined : shown;
}

/** Het eind van de draad: de score van je outfit. Veert op zodra hij verandert. */
export function ScoreDot({ score }: { score?: number }) {
  const shown = useCount(score, useReducedMotion());
  const scale = useSharedValue(1);
  useEffect(() => {
    if (score === undefined) return;
    scale.set(withSequence(withTiming(0.9, { duration: 90 }), withSpring(1, { damping: 7, stiffness: 190, mass: 0.7 })));
  }, [score, scale]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Animated.View style={[styles.dot, style]}>
      <Text style={styles.score} maxFontSizeMultiplier={1.15}>
        {shown ?? "··"}
      </Text>
    </Animated.View>
  );
}

export function fitWord(score: number): string {
  return score >= 75 ? "Zit strak" : score >= 50 ? "Past goed" : score >= 30 ? "Kan" : "Zit los";
}

const styles = StyleSheet.create({
  dot: { width: SCORE_DOT, height: SCORE_DOT, borderRadius: SCORE_DOT / 2, backgroundColor: colors.thread, alignItems: "center", justifyContent: "center" },
  score: { fontFamily: fonts.bodySemi, fontSize: 25, lineHeight: 30, letterSpacing: -0.6, color: colors.onInk },
});
