import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { colors, space, type } from "@/lib/theme";
import { Icon, type IconName } from "./Icon";

interface Props {
  icon: IconName;
  title: string;
  text?: string;
  action?: ReactNode;
}

export function EmptyState({ icon, title, text, action }: Props) {
  return (
    <View style={styles.root}>
      <View style={styles.icon}>
        <Icon name={icon} size={34} color={colors.primary} weight="light" />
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
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: space.xs,
  },
  center: { textAlign: "center" },
  text: { maxWidth: 300 },
  action: { alignSelf: "stretch", marginTop: space.md },
});
