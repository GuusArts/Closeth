import { StyleSheet, View, type ViewStyle } from "react-native";
import type { ClothingItem } from "@/lib/types";
import { colors, radius } from "@/lib/theme";
import { ItemImage } from "./ItemImage";

/** 2x2-collage van de eerste vier kledingstukken van een outfit. */
export function OutfitCollage({ items, size, style }: { items: ClothingItem[]; size: number; style?: ViewStyle }) {
  const cells = items.slice(0, 4);
  const cell = (size - 3) / 2;
  return (
    <View style={[styles.grid, { width: size, height: size }, style]}>
      {[0, 1, 2, 3].map((i) => (
        <View key={i} style={{ width: cell, height: cell }}>
          {cells[i] ? (
            <ItemImage path={cells[i].image_path} style={StyleSheet.absoluteFill} contentFit="cover" />
          ) : (
            <View style={[StyleSheet.absoluteFill, styles.empty]} />
          )}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 3,
    borderRadius: radius.card,
    overflow: "hidden",
    backgroundColor: colors.surface,
  },
  empty: { backgroundColor: colors.surfaceAlt },
});
