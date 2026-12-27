import type { ReactNode, RefObject } from "react";
import { ScrollView, type ScrollViewInstance, StyleSheet, View, type ViewStyle } from "react-native";
import { SafeAreaView, type Edge } from "react-native-safe-area-context";
import { colors, PAGE, space } from "@/lib/theme";

interface Props {
  children: ReactNode;
  scroll?: boolean;
  edges?: Edge[];
  style?: ViewStyle;
  padded?: boolean;
  /** Extra ruimte onderaan, bv. voor de zwevende tabbalk. */
  bottomSpace?: number;
  /** Om zelf te kunnen schuiven, bv. terug naar boven. */
  scroller?: RefObject<ScrollViewInstance | null>;
}

export function Screen({ children, scroll = true, edges = ["top"], style, padded = true, bottomSpace, scroller }: Props) {
  const inner = padded ? styles.padded : undefined;
  const bottom = { paddingBottom: bottomSpace ?? space.xxxl };
  return (
    <SafeAreaView style={styles.root} edges={edges}>
      {scroll ? (
        <ScrollView ref={scroller} contentContainerStyle={[inner, bottom, style]} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.fill, inner, style]}>{children}</View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  fill: { flex: 1 },
  padded: { paddingHorizontal: PAGE },
});
