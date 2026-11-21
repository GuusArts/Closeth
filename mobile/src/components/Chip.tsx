import { Feather } from "@expo/vector-icons";
import type { ComponentProps } from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import { colors, fonts, radius, space } from "@/lib/theme";

interface Props {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: ComponentProps<typeof Feather>["name"];
}

export function Chip({ label, selected, onPress, icon }: Props) {
  const fg = selected ? colors.onInk : colors.ink;
  return (
    <Pressable
      accessibilityRole={onPress ? "button" : "text"}
      accessibilityState={{ selected }}
      onPress={onPress}
      disabled={!onPress}
      hitSlop={6}
      style={[styles.chip, selected ? styles.selected : styles.idle]}
    >
      {icon && <Feather name={icon} size={13} color={fg} />}
      <Text style={[styles.label, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 36,
    paddingHorizontal: space.lg,
    borderRadius: radius.chip,
    borderWidth: 1,
  },
  idle: { backgroundColor: "transparent", borderColor: colors.line },
  selected: { backgroundColor: colors.ink, borderColor: colors.ink },
  label: { fontFamily: fonts.bodyMedium, fontSize: 13.5 },
});
