import { Feather } from "@expo/vector-icons";
import type { ComponentProps, ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { colors, space, type } from "@/lib/theme";

interface Props {
  icon: ComponentProps<typeof Feather>["name"];
  title: string;
  text?: string;
  action?: ReactNode;
}

export function EmptyState({ icon, title, text, action }: Props) {
  return (
    <View style={styles.root}>
      <View style={styles.icon}>
        <Feather name={icon} size={26} color={colors.accent} />
      </View>
      <Text style={[type.h2, styles.center]}>{title}</Text>
      {text && <Text style={[type.small, styles.center]}>{text}</Text>}
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: "center", gap: space.md, paddingVertical: space.xxl, paddingHorizontal: space.xl },
  icon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.accentSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  center: { textAlign: "center" },
});
