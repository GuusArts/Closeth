import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { space, type } from "@/lib/theme";

/** Titel van een scherm, met eventueel een rustige regel eronder. */
export function ScreenHeader({ sub, title, right }: { sub?: string; title: string; right?: ReactNode }) {
  return (
    <View style={styles.row}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={type.title} accessibilityRole="header">
          {title}
        </Text>
        {sub ? <Text style={type.small}>{sub}</Text> : null}
      </View>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-end", gap: space.md, paddingTop: space.lg },
});
