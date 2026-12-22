import { ActivityIndicator, Pressable, StyleSheet, Text, View, type ViewStyle } from "react-native";
import { colors, fonts, radius, space } from "@/lib/theme";
import { Icon, type IconName } from "./Icon";

type Variant = "primary" | "secondary" | "smart" | "ghost" | "danger";

interface Props {
  label: string;
  onPress?: () => void;
  variant?: Variant;
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
  /** Alle knoppen zijn 54px hoog; "md" blijft voor compatibiliteit. */
  size?: "md" | "lg";
}

export function Button({ label, onPress, variant = "primary", icon, loading, disabled, style }: Props) {
  const v = variants[variant];
  const isDisabled = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      onPress={onPress}
      disabled={isDisabled}
      style={({ pressed }) => [
        styles.base,
        variant === "ghost" && styles.ghost,
        { backgroundColor: v.bg, borderColor: v.border },
        pressed && { opacity: 0.85 },
        isDisabled && { opacity: 0.4 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={v.fg} />
      ) : (
        <View style={styles.row}>
          {icon && <Icon name={icon} size={19} color={v.fg} weight={icon === "ai" ? "fill" : "regular"} />}
          <Text style={[styles.label, { color: v.fg }]}>{label}</Text>
        </View>
      )}
    </Pressable>
  );
}

const variants: Record<Variant, { bg: string; fg: string; border: string }> = {
  primary: { bg: colors.primary, fg: colors.onInk, border: colors.primary },
  secondary: { bg: colors.surface, fg: colors.ink, border: colors.line },
  smart: { bg: colors.smart, fg: colors.onInk, border: colors.smart },
  ghost: { bg: "transparent", fg: colors.ink, border: "transparent" },
  danger: { bg: "transparent", fg: colors.danger, border: colors.line },
};

const styles = StyleSheet.create({
  base: {
    minHeight: 54,
    borderRadius: radius.button,
    borderWidth: 1,
    paddingHorizontal: space.xl,
    alignItems: "center",
    justifyContent: "center",
  },
  ghost: { minHeight: 44 },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm },
  label: { fontFamily: fonts.bodySemi, fontSize: 15, letterSpacing: 0.1 },
});
