import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { click } from "@/lib/feel";
import { colors, radius, type } from "@/lib/theme";

const EDGE = 4;

/** Twee of drie standen naast elkaar; het witte vlak schuift mee naar wat je kiest. */
export function Segments<K extends string>({ options, value, onChange }: { options: readonly { key: K; label: string }[]; value: K; onChange: (key: K) => void }) {
  const [width, setWidth] = useState(0);
  const at = Math.max(0, options.findIndex((o) => o.key === value)), cell = (width - EDGE * 2) / options.length;
  const x = useSharedValue(at);
  useEffect(() => {
    x.value = withSpring(at, { damping: 20, stiffness: 240, mass: 0.7 });
  }, [at, x]);
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: x.value * cell }] }));
  return (
    <View role="tablist" style={styles.track} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 && <Animated.View style={[styles.thumb, { width: cell }, thumb]} />}
      {options.map((o) => (
        <Pressable
          key={o.key}
          accessibilityRole="tab"
          accessibilityState={{ selected: o.key === value }}
          onPress={() => {
            if (o.key === value) return;
            click();
            onChange(o.key);
          }}
          style={styles.option}
        >
          <Text style={[type.h3, o.key !== value && { color: colors.muted }]}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { flexDirection: "row", height: 48, padding: EDGE, borderRadius: radius.card, backgroundColor: colors.surface },
  thumb: { position: "absolute", left: EDGE, top: EDGE, bottom: EDGE, borderRadius: radius.card - 3, backgroundColor: colors.bg, boxShadow: "0 1px 6px rgba(17,17,17,0.12)" },
  option: { flex: 1, alignItems: "center", justifyContent: "center" },
});
