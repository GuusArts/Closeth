import { useEffect } from "react";
import { Pressable, StyleSheet, Text, View, type ViewStyle } from "react-native";
import Animated, { FadeInDown, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from "react-native-reanimated";
import { click } from "@/lib/feel";
import type { Nudge } from "@/lib/nudge";
import { openQuick } from "@/lib/quick";
import { colors, radius, space, type } from "@/lib/theme";
import { Hanger } from "./Hanger";

/** Een lege hanger met een vriendelijk zetje: dit mist er nog, en zo hang je het erbij. */
export function NudgeCard({ nudge, style }: { nudge: Nudge; style?: ViewStyle }) {
  const swing = useSharedValue(0);
  useEffect(() => {
    swing.set(withDelay(420, withSequence(withTiming(11, { duration: 170 }), withSpring(0, { damping: 2.6, stiffness: 46, mass: 0.8 }))));
  }, [swing]);
  const hang = useAnimatedStyle(() => ({ transform: [{ rotate: `${swing.value}deg` }] }));
  return (
    <Animated.View entering={FadeInDown.duration(260)} style={style}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${nudge.title}. ${nudge.text} ${nudge.label}`}
        onPress={() => {
          click();
          openQuick(nudge.query);
        }}
        style={({ pressed }) => [styles.card, pressed && { transform: [{ scale: 0.985 }] }]}
      >
        <Animated.View style={[styles.hanger, hang]}>
          <Hanger width={64} />
        </Animated.View>
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={type.h3}>{nudge.title}</Text>
          <Text style={type.small}>{nudge.text}</Text>
          <Text style={[type.link, { marginTop: 5 }]}>{nudge.label}</Text>
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: "row", gap: space.lg, padding: space.lg, borderRadius: radius.card, backgroundColor: colors.surface },
  hanger: { transformOrigin: "50% 12%", marginTop: 2 },
});
