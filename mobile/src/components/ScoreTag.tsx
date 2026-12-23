import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withSpring, withTiming } from "react-native-reanimated";
import { colors, fonts } from "@/lib/theme";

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

/** Kaartje aan de kleding met de score. Hangt schever naarmate de outfit minder past, en zwaait even na. */
export function ScoreTag({ score, word, hole = colors.primary }: { score?: number; word: string; hole?: string }) {
  const tilt = score === undefined ? 0 : (100 - score) / 6 - 4;
  const shown = useCount(score, useReducedMotion());
  const turn = useSharedValue(tilt);
  useEffect(() => {
    turn.value = withSequence(withTiming(tilt + 7, { duration: 130 }), withSpring(tilt, { damping: 4, stiffness: 90, mass: 0.6 }));
  }, [tilt, turn]);
  const swing = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value}deg` }] }));
  return (
    <Animated.View style={[styles.tag, swing]}>
      <View style={[styles.hole, { backgroundColor: hole }]} />
      <Text style={styles.score}>{shown ?? "··"}</Text>
      <Text style={styles.word}>{word}</Text>
    </Animated.View>
  );
}

export function fitWord(score: number): string {
  return score >= 75 ? "zit strak" : score >= 50 ? "past goed" : score >= 30 ? "kan" : "zit los";
}

const styles = StyleSheet.create({
  tag: {
    width: 86,
    paddingTop: 22,
    paddingBottom: 10,
    alignItems: "center",
    backgroundColor: colors.bg,
    borderTopLeftRadius: 43,
    borderTopRightRadius: 43,
    borderBottomLeftRadius: 10,
    borderBottomRightRadius: 10,
    transformOrigin: "50% 12%",
  },
  hole: { position: "absolute", top: 8, width: 10, height: 10, borderRadius: 5 },
  score: { fontFamily: fonts.display, fontSize: 38, lineHeight: 42, letterSpacing: -1, color: colors.ink },
  word: { fontFamily: fonts.mono, fontSize: 12, lineHeight: 16, color: colors.ink },
});
