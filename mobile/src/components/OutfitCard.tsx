import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors, fonts, space, type } from "@/lib/theme";
import { outfitItems, type Outfit } from "@/lib/types";
import { Cutout } from "./Cutout";
import { Icon } from "./Icon";

const CLOTH = [
  { bg: colors.primary, fg: colors.onInk },
  { bg: colors.accent, fg: colors.ink },
  { bg: colors.pink, fg: colors.ink },
  { bg: colors.smart, fg: colors.onInk },
];
const ORDER = ["dress", "top", "outerwear", "bottom", "shoes", "accessory"];

interface Props {
  outfit: Outfit;
  onToggleFavorite?: () => void;
  /** Plek in de stapel; bepaalt de kleur van de stof. */
  index?: number;
  /** In de stapel liggen de kaarten over elkaar. */
  stacked?: boolean;
}

/** Een outfit als gevouwen stof, met de stukken zelf erop. */
export function OutfitCard({ outfit, onToggleFavorite, index = 0, stacked = false }: Props) {
  const cloth = CLOTH[index % CLOTH.length];
  const items = outfitItems(outfit);
  const show = [...items].sort((a, b) => ORDER.indexOf(a.category ?? "") - ORDER.indexOf(b.category ?? "")).slice(0, 3);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${outfit.name}${outfit.score != null ? `, score ${outfit.score}` : ""}`}
      onPress={() => router.push({ pathname: "/outfit/[id]", params: { id: outfit.id } })}
      style={({ pressed }) => [styles.card, stacked ? styles.stacked : styles.loose, { backgroundColor: cloth.bg }, pressed && { opacity: 0.94 }]}
    >
      <View style={[styles.stitch, { borderColor: cloth.fg }]} />
      <View style={styles.pieces} pointerEvents="none">
        {show.map((item, i) => (
          <Cutout
            key={item.id}
            item={item}
            width={i === 2 ? 70 : 104}
            height={i === 2 ? 50 : 122}
            style={[styles.piece, [{ left: 0, top: 0, transform: [{ rotate: "-6deg" }] }, { left: 74, top: 10, transform: [{ rotate: "5deg" }] }, { left: 14, top: 104 }][i]]}
          />
        ))}
      </View>
      <View style={styles.body}>
        <Text style={[type.h2, { color: cloth.fg }]} numberOfLines={3}>
          {outfit.name}
        </Text>
        <Text style={[type.eyebrow, { color: cloth.fg }]} numberOfLines={1}>
          {[outfit.occasion?.toLowerCase(), `${items.length} stukken`].filter(Boolean).join(" / ")}
        </Text>
        <View style={styles.row}>
          {outfit.score != null && (
            <View style={styles.tag}>
              <Text style={styles.score}>{outfit.score}</Text>
            </View>
          )}
          {onToggleFavorite && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={outfit.is_favorite ? "Verwijder uit favorieten" : "Markeer als favoriet"}
              onPress={onToggleFavorite}
              hitSlop={12}
            >
              <Icon name="favorite" size={24} color={cloth.fg} weight={outfit.is_favorite ? "fill" : "regular"} />
            </Pressable>
          )}
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { overflow: "hidden", paddingHorizontal: space.xl, paddingTop: 34 },
  stacked: { minHeight: 236, borderTopLeftRadius: 34, borderTopRightRadius: 34, marginBottom: -40 },
  loose: { minHeight: 190, borderRadius: 26, paddingBottom: space.lg },
  stitch: { position: "absolute", top: 15, left: 30, right: 30, height: 0, borderTopWidth: 2, borderStyle: "dashed", opacity: 0.5 },
  body: { width: "52%", gap: space.sm },
  row: { flexDirection: "row", alignItems: "center", gap: space.lg, marginTop: 2 },
  tag: {
    minWidth: 44,
    height: 34,
    paddingHorizontal: 11,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.bg,
    borderTopLeftRadius: 8,
    borderBottomLeftRadius: 8,
    borderTopRightRadius: 17,
    borderBottomRightRadius: 17,
  },
  score: { fontFamily: fonts.display, fontSize: 20, lineHeight: 24, color: colors.ink },
  pieces: { position: "absolute", right: 2, top: 28, width: 182, height: 160 },
  piece: { position: "absolute" },
});
