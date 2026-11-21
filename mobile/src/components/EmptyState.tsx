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
        <Feather name={icon} size={24} color={colors.gold} />
      </View>
      <Text style={[type.h2, styles.center]}>{title}</Text>
      {text && <Text style={[type.small, styles.center, styles.text]}>{text}</Text>}
      {action && <View style={styles.action}>{action}</View>}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: "center", gap: space.md, paddingVertical: space.xxxl, paddingHorizontal: space.xl },
  icon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.goldSoft,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: space.xs,
  },
  center: { textAlign: "center" },
  text: { maxWidth: 300 },
  action: { alignSelf: "stretch", marginTop: space.md },
});
