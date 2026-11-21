import { Feather } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";
import { colors, fonts } from "@/lib/theme";
import { Glass } from "./Glass";

interface Props {
  label?: string;
  /** Pulserende gouden stip i.p.v. sterretje (bezig met analyseren). */
  pulsing?: boolean;
  /** Ligt op een foto: matglas i.p.v. zacht goud. */
  onImage?: boolean;
}

export function AiBadge({ label = "Door AI", pulsing, onImage }: Props) {
  const inner = (
    <View style={styles.row}>
      {pulsing ? <PulseDot /> : <Feather name="star" size={12} color={colors.gold} />}
      <Text style={styles.text}>{label}</Text>
    </View>
  );
  if (onImage) return <Glass style={styles.pad}>{inner}</Glass>;
  return <View style={[styles.pad, styles.soft]}>{inner}</View>;
}

function PulseDot() {
  const [opacity] = useState(() => new Animated.Value(1));
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.25, duration: 700, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);
  return <Animated.View style={[styles.dot, { opacity }]} />;
}

const styles = StyleSheet.create({
  pad: { alignSelf: "flex-start", paddingHorizontal: 10, paddingVertical: 5 },
  soft: { backgroundColor: colors.goldSoft, borderRadius: 999 },
  row: { flexDirection: "row", alignItems: "center", gap: 5 },
  text: { fontFamily: fonts.bodySemi, fontSize: 11, color: colors.ink },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.gold },
});
