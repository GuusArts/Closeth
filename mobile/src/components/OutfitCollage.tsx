import { StyleSheet, View, type ViewStyle } from "react-native";
import type { ClothingItem } from "@/lib/types";
import { colors, radius } from "@/lib/theme";
import { Glass } from "./Glass";
import { Icon } from "./Icon";
import { ItemImage } from "./ItemImage";

/** 2x2-collage van de eerste vier kledingstukken van een outfit. Winkelstukken krijgen een klein winkellabel. */
export function OutfitCollage({ items, size, style }: { items: ClothingItem[]; size: number; style?: ViewStyle }) {
  const cells = items.slice(0, 4);
  const cell = (size - 3) / 2;
  const tag = Math.max(18, Math.min(28, Math.round(cell * 0.22)));
  return (
    <View style={[styles.grid, { width: size, height: size }, style]}>
      {[0, 1, 2, 3].map((i) => (
        <View key={i} style={{ width: cell, height: cell }}>
          {cells[i] ? (
            <>
              <ItemImage
                path={cells[i].image_path}
                color={cells[i].primary_color}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
              />
              {cells[i].owned === false && (
                <Glass
                  style={[styles.tag, { width: tag, height: tag, borderRadius: tag / 2 }]}
                  radius={tag / 2}
                >
                  <Icon name="shop" size={Math.round(tag * 0.55)} color={colors.accent} weight="fill" />
                </Glass>
              )}
            </>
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
  tag: { position: "absolute", top: 4, right: 4, alignItems: "center", justifyContent: "center" },
});
