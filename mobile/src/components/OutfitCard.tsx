import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors, radius, space, type } from "@/lib/theme";
import { outfitItems, type Outfit } from "@/lib/types";
import { AiBadge } from "./AiBadge";
import { OutfitCollage } from "./OutfitCollage";
import { Icon } from "./Icon";

export function OutfitCard({ outfit, onToggleFavorite }: { outfit: Outfit; onToggleFavorite?: () => void }) {
  const items = outfitItems(outfit);
  const meta = [outfit.score != null ? `Past ${outfit.score}/100` : null, outfit.occasion, `${items.length} stukken`].filter(Boolean).join(" · ");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={outfit.name}
      onPress={() => router.push({ pathname: "/outfit/[id]", params: { id: outfit.id } })}
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.92 }]}
    >
      <OutfitCollage items={items} size={104} />
      <View style={styles.body}>
        {outfit.source === "ai" && <AiBadge />}
        <Text style={type.h2} numberOfLines={2}>
          {outfit.name}
        </Text>
        <Text style={type.small} numberOfLines={1}>
          {meta}
        </Text>
      </View>
      {onToggleFavorite && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={outfit.is_favorite ? "Verwijder uit favorieten" : "Markeer als favoriet"}
          onPress={onToggleFavorite}
          hitSlop={10}
          style={styles.heart}
        >
          <Icon name="favorite" size={20} color={outfit.is_favorite ? colors.accent : colors.muted} weight={outfit.is_favorite ? "fill" : "light"} />
        </Pressable>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    gap: space.lg,
    padding: space.md,
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  body: { flex: 1, gap: space.sm, justifyContent: "center" },
  heart: { alignSelf: "flex-start", padding: 4 },
});
