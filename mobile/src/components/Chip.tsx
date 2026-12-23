import { Pressable, StyleSheet, Text } from "react-native";
import { colors, fonts, radius, space } from "@/lib/theme";
import { Icon, type IconName } from "./Icon";

interface Props {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: IconName;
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
      {icon && <Icon name={icon} size={16} color={fg} weight="regular" />}
      <Text style={[styles.label, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 38,
    paddingHorizontal: space.lg,
    borderRadius: radius.round,
  },
  idle: { backgroundColor: colors.surface },
  selected: { backgroundColor: colors.ink },
  label: { fontFamily: fonts.bodyMedium, fontSize: 14 },
});
