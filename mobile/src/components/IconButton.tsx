import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { colors } from "@/lib/theme";
import { Glass } from "./Glass";
import { Icon, type IconName } from "./Icon";
import type { IconWeight } from "phosphor-react-native";

interface Props {
  icon: IconName;
  weight?: IconWeight;
  accessibilityLabel: string;
  onPress?: () => void;
  /** "glass" voor knoppen die op een foto liggen. */
  variant?: "surface" | "glass";
  color?: string;
  style?: StyleProp<ViewStyle>;
}

/** Ronde 44px icoonknop. */
export function IconButton({ icon, weight = "regular", accessibilityLabel, onPress, variant = "surface", color = colors.ink, style }: Props) {
  const content = <Icon name={icon} size={20} color={color} weight={weight} />;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [pressed && { opacity: 0.8 }, style]}
    >
      {variant === "glass" ? (
        <Glass style={styles.base}>
          {/* View om het icoon: op web valt een kale svg achter de glaslagen. */}
          <View>{content}</View>
        </Glass>
      ) : (
        <View style={[styles.base, styles.surface]}>{content}</View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  surface: { borderRadius: 22, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
});
