import { StyleSheet, Text, View } from "react-native";
import type { AiStatus } from "@/lib/types";
import { colors, fonts } from "@/lib/theme";
import { AiBadge } from "./AiBadge";

const LABELS: Record<AiStatus, string> = {
  pending: "Wacht op AI",
  processing: "AI analyseert",
  done: "Klaar",
  failed: "Mislukt",
};

export function StatusBadge({ status, onImage }: { status: AiStatus; onImage?: boolean }) {
  if (status === "done") return null;
  if (status === "failed") {
    return (
      <View style={styles.failed}>
        <Text style={styles.failedText}>{LABELS.failed}</Text>
      </View>
    );
  }
  return <AiBadge label={LABELS[status]} pulsing onImage={onImage} />;
}

const styles = StyleSheet.create({
  failed: {
    alignSelf: "flex-start",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: colors.dangerSoft,
  },
  failedText: { fontFamily: fonts.bodySemi, fontSize: 11, color: colors.danger },
});
