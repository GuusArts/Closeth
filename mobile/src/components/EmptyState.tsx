import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { colors, radius, space, type } from "@/lib/theme";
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
        <Icon name={icon} size={28} color={colors.ink} weight="regular" />
      </View>
      <Text style={[type.h2, styles.center]}>{title}</Text>
      {text && <Text style={[type.body, styles.center, styles.text]}>{text}</Text>}
      {action && <View style={styles.action}>{action}</View>}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: "center", gap: space.md, paddingVertical: space.xxxl, paddingHorizontal: space.xl },
  icon: {
    width: 64,
    height: 64,
    borderRadius: radius.card,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: space.xs,
  },
  center: { textAlign: "center" },
  text: { maxWidth: 300, color: colors.muted },
  action: { alignSelf: "stretch", marginTop: space.md },
});
