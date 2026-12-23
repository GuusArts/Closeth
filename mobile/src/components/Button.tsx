import { ActivityIndicator, Pressable, StyleSheet, Text, View, type ViewStyle } from "react-native";
import { colors, fonts, radius, space } from "@/lib/theme";
import { Icon, type IconName } from "./Icon";

type Variant = "primary" | "secondary" | "ghost" | "danger";

interface Props {
  label: string;
  onPress?: () => void;
  variant?: Variant;
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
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
        { backgroundColor: v.bg },
        pressed && { transform: [{ scale: 0.98 }] },
        isDisabled && { opacity: 0.35 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={v.fg} />
      ) : (
        <View style={styles.row}>
          {icon && <Icon name={icon} size={19} color={v.fg} weight="regular" />}
          <Text style={[styles.label, { color: v.fg }]}>{label}</Text>
        </View>
      )}
    </Pressable>
  );
}

const variants: Record<Variant, { bg: string; fg: string }> = {
  primary: { bg: colors.ink, fg: colors.onInk },
  secondary: { bg: colors.surface, fg: colors.ink },
  ghost: { bg: "transparent", fg: colors.ink },
  danger: { bg: "transparent", fg: colors.danger },
};

const styles = StyleSheet.create({
  base: {
    minHeight: 52,
    borderRadius: radius.card,
    paddingHorizontal: space.xl,
    alignItems: "center",
    justifyContent: "center",
  },
  ghost: { minHeight: 44 },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm },
  label: { fontFamily: fonts.bodySemi, fontSize: 15, lineHeight: 21 },
});
