import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors, fonts, radius, space, type } from "@/lib/theme";
import { outfitItems, type Outfit } from "@/lib/types";
import { Icon } from "./Icon";
import { MiniLook } from "./MiniLook";

/** Een bewaarde outfit: de kleren zelf op een rustig vlak, met score en naam. */
export function OutfitCard({ outfit, width, onToggleFavorite }: { outfit: Outfit; width: number; onToggleFavorite?: () => void }) {
  const items = outfitItems(outfit), height = Math.round(width * 1.32);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${outfit.name}${outfit.score != null ? `, score ${outfit.score}` : ""}`}
      onPress={() => router.push({ pathname: "/outfit/[id]", params: { id: outfit.id } })}
      style={({ pressed }) => [{ width }, pressed && { transform: [{ scale: 0.98 }] }]}
    >
      <View style={[styles.plane, { height }]}>
        <MiniLook items={items} width={width - 16} height={height - 16} />
        {outfit.score != null && (
          <View style={styles.score}>
            <Text style={styles.scoreText}>{outfit.score}</Text>
          </View>
        )}
      </View>
      <View style={styles.foot}>
        <View style={{ flex: 1 }}>
          <Text style={type.h3} numberOfLines={1}>
            {outfit.name}
          </Text>
          <Text style={type.small} numberOfLines={1}>
            {[outfit.occasion, `${items.length} stukken`].filter(Boolean).join(", ")}
          </Text>
        </View>
        {onToggleFavorite && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={outfit.is_favorite ? "Verwijder uit favorieten" : "Markeer als favoriet"}
            onPress={onToggleFavorite}
            hitSlop={8}
            style={({ pressed }) => [styles.heart, pressed && { transform: [{ scale: 0.85 }] }]}
          >
            <Icon name="favorite" size={20} color={outfit.is_favorite ? colors.thread : colors.ink} weight={outfit.is_favorite ? "fill" : "regular"} />
          </Pressable>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  plane: { borderRadius: radius.card, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  score: { position: "absolute", left: 10, bottom: 10, minWidth: 36, height: 36, paddingHorizontal: 6, borderRadius: 18, backgroundColor: colors.thread, alignItems: "center", justifyContent: "center" },
  scoreText: { fontFamily: fonts.bodySemi, fontSize: 15, lineHeight: 20, color: colors.onInk },
  foot: { flexDirection: "row", alignItems: "center", marginTop: space.sm },
  heart: { width: 36, height: 36, marginRight: -8, alignItems: "center", justifyContent: "center" },
});
