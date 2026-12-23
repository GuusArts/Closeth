import type { ReactNode } from "react";
import { Modal, Pressable, StyleSheet, View, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, PAGE, radius, space } from "@/lib/theme";

/** Lade die van onderen komt; ernaast tikken sluit hem. */
export function Sheet({ open, onClose, children, style }: { open: boolean; onClose: () => void; children: ReactNode; style?: ViewStyle }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable accessibilityRole="button" accessibilityLabel="Lade dicht" style={{ flex: 1 }} onPress={onClose} />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + space.md }, style]}>{children}</View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: { backgroundColor: colors.bg, borderTopLeftRadius: radius.hero, borderTopRightRadius: radius.hero, paddingHorizontal: PAGE, paddingTop: space.xl, gap: space.md },
});
