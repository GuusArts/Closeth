import { StyleSheet, Text, View } from "react-native";
import { colors, fonts } from "@/lib/theme";

/** Kaartje aan de kleding met de score. Hangt schever naarmate de outfit minder past. */
export function ScoreTag({ score, word, hole = colors.primary }: { score?: number; word: string; hole?: string }) {
  const tilt = score === undefined ? 0 : (100 - score) / 6 - 4;
  return (
    <View style={[styles.tag, { transform: [{ rotate: `${tilt}deg` }], transformOrigin: "50% 12%" }]}>
      <View style={[styles.hole, { backgroundColor: hole }]} />
      <Text style={styles.score}>{score ?? "··"}</Text>
      <Text style={styles.word}>{word}</Text>
    </View>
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
  },
  hole: { position: "absolute", top: 8, width: 10, height: 10, borderRadius: 5 },
  score: { fontFamily: fonts.display, fontSize: 38, lineHeight: 42, letterSpacing: -1, color: colors.ink },
  word: { fontFamily: fonts.mono, fontSize: 12, lineHeight: 16, color: colors.ink },
});
