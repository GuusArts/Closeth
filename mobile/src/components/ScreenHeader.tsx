import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { space, type } from "@/lib/theme";

/** Redactionele kop: kleine kapitalen-regel boven een serif titel. */
export function ScreenHeader({ eyebrow, title, right }: { eyebrow?: string; title: string; right?: ReactNode }) {
  return (
    <View style={styles.row}>
      <View style={{ flex: 1, gap: space.sm }}>
        {eyebrow ? <Text style={type.eyebrow}>{eyebrow}</Text> : null}
        <Text style={type.title} accessibilityRole="header">
          {title}
        </Text>
      </View>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-end", gap: space.md, paddingTop: space.lg },
});
