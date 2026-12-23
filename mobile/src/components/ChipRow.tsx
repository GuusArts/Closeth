import type { ReactNode } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { PAGE, space } from "@/lib/theme";

/** Horizontaal scrollende rij chips; met wrap=true een regel die afbreekt. */
export function ChipRow({ children, wrap }: { children: ReactNode; wrap?: boolean }) {
  if (wrap) return <View style={styles.wrap}>{children}</View>;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.row}>
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  // Schuift door tot de rand van het scherm, niet tot de marge.
  bleed: { marginHorizontal: -PAGE },
  row: { gap: space.sm, paddingHorizontal: PAGE },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
});
