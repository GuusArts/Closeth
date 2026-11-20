import type { ReactNode } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { space } from "@/lib/theme";

/** Horizontaal scrollende rij chips; met wrap=true een regel die afbreekt. */
export function ChipRow({ children, wrap }: { children: ReactNode; wrap?: boolean }) {
  if (wrap) return <View style={styles.wrap}>{children}</View>;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: space.sm, paddingVertical: 2 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
});
