import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { space, type } from "@/lib/theme";

/** Kop boven een deel van een scherm. */
export function SectionHeader({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <View style={styles.row}>
      <Text style={type.h2} accessibilityRole="header">
        {title}
      </Text>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: space.xxl,
    marginBottom: space.md,
  },
});
