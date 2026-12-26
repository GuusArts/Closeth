import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { colors, fonts, radius } from "@/lib/theme";
import { Glass } from "./Glass";
import { Icon, type IconName } from "./Icon";
import type { IconWeight } from "phosphor-react-native";

interface Props {
  /** Een tekening, of een heel kort woord zoals "3D". */
  icon: IconName | "3D";
  weight?: IconWeight;
  accessibilityLabel: string;
  onPress?: () => void;
  /** "glass" voor knoppen die op een foto liggen, "white" voor knoppen op een grijs vlak. */
  variant?: "surface" | "glass" | "white";
  color?: string;
  /** Zo hoog als de knop ernaast. */
  size?: number;
  style?: StyleProp<ViewStyle>;
}

/** Knop van 44px met een icoon. */
export function IconButton({ icon, weight = "regular", accessibilityLabel, onPress, variant = "surface", color = colors.ink, size = 44, style }: Props) {
  const content = icon === "3D" ? <Text style={[styles.word, { color }]}>3D</Text> : <Icon name={icon} size={20} color={color} weight={weight} />;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [pressed && { opacity: 0.8 }, style]}
    >
      {variant === "glass" ? (
        <Glass style={styles.base} radius={radius.card}>
          {/* View om het icoon: op web valt een kale svg achter de glaslagen. */}
          <View>{content}</View>
        </Glass>
      ) : (
        <View style={[styles.base, { width: size, height: size }, styles.surface, variant === "white" && { backgroundColor: colors.bg }]}>{content}</View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  word: { fontFamily: fonts.bodySemi, fontSize: 16, lineHeight: 21, letterSpacing: -0.3 },
  surface: { borderRadius: radius.card, backgroundColor: colors.surface },
});
