import { Feather } from "@expo/vector-icons";
import type { ComponentProps } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type ViewStyle } from "react-native";
import { colors, fonts, radius, space } from "@/lib/theme";

type Variant = "primary" | "secondary" | "ghost" | "danger";

interface Props {
  label: string;
  onPress?: () => void;
  variant?: Variant;
  icon?: ComponentProps<typeof Feather>["name"];
  loading?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
  size?: "md" | "lg";
}

export function Button({ label, onPress, variant = "primary", icon, loading, disabled, style, size = "md" }: Props) {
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
        size === "lg" && styles.lg,
        { backgroundColor: v.bg, borderColor: v.border },
        pressed && { opacity: 0.85 },
        isDisabled && { opacity: 0.5 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={v.fg} />
      ) : (
        <View style={styles.row}>
          {icon && <Feather name={icon} size={18} color={v.fg} />}
          <Text style={[styles.label, { color: v.fg }]}>{label}</Text>
        </View>
      )}
    </Pressable>
  );
}

const variants: Record<Variant, { bg: string; fg: string; border: string }> = {
  primary: { bg: colors.accent, fg: colors.onAccent, border: colors.accent },
  secondary: { bg: colors.surface, fg: colors.ink, border: colors.line },
  ghost: { bg: "transparent", fg: colors.accent, border: "transparent" },
  danger: { bg: colors.surface, fg: colors.danger, border: colors.line },
};

const styles = StyleSheet.create({
  base: {
    minHeight: 48,
    borderRadius: radius.button,
    borderWidth: 1,
    paddingHorizontal: space.lg,
    alignItems: "center",
    justifyContent: "center",
  },
  lg: { minHeight: 56 },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm },
  label: { fontFamily: fonts.bodySemi, fontSize: 15 },
});
