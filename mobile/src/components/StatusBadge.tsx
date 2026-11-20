import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import type { AiStatus } from "@/lib/types";
import { colors, fonts, radius } from "@/lib/theme";

const LABELS: Record<AiStatus, string> = {
  pending: "Wacht op AI",
  processing: "AI analyseert",
  done: "Klaar",
  failed: "Mislukt",
};

export function StatusBadge({ status }: { status: AiStatus }) {
  if (status === "done") return null;
  const failed = status === "failed";
  return (
    <View style={[styles.badge, failed && styles.failed]}>
      {!failed && <ActivityIndicator size="small" color={colors.accent} />}
      <Text style={[styles.text, failed && { color: colors.danger }]}>{LABELS[status]}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.chip,
    backgroundColor: colors.accentSoft,
  },
  failed: { backgroundColor: "#FDECEA" },
  text: { fontFamily: fonts.bodySemi, fontSize: 11, color: colors.accent },
});
