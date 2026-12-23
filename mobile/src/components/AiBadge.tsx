import { useEffect, useState } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";
import { colors, fonts } from "@/lib/theme";
import { Glass } from "./Glass";
import { Icon } from "./Icon";

interface Props {
  label?: string;
  /** Pulserende stip in plaats van een sterretje: er wordt nog gekeken. */
  pulsing?: boolean;
  /** Ligt op een foto: matglas in plaats van een vlak. */
  onImage?: boolean;
}

export function AiBadge({ label = "Door AI", pulsing, onImage }: Props) {
  const inner = (
    <View style={styles.row}>
      {pulsing ? <PulseDot /> : <Icon name="ai" size={12} color={colors.thread} weight="fill" />}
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
  soft: { backgroundColor: colors.surface, borderRadius: 999 },
  row: { flexDirection: "row", alignItems: "center", gap: 5 },
  text: { fontFamily: fonts.bodySemi, fontSize: 12, color: colors.ink },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.thread },
});
