import { Feather } from "@expo/vector-icons";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors, fonts, radius, space, type } from "@/lib/theme";
import { outfitItems, type Outfit } from "@/lib/types";
import { OutfitCollage } from "./OutfitCollage";

export function OutfitCard({ outfit, onToggleFavorite }: { outfit: Outfit; onToggleFavorite?: () => void }) {
  const items = outfitItems(outfit);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={outfit.name}
      onPress={() => router.push({ pathname: "/outfit/[id]", params: { id: outfit.id } })}
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.92 }]}
    >
      <OutfitCollage items={items} size={96} />
      <View style={styles.body}>
        <View style={styles.titleRow}>
          {outfit.source === "ai" && (
            <View style={styles.aiBadge}>
              <Feather name="zap" size={11} color={colors.accent} />
              <Text style={styles.aiText}>AI</Text>
            </View>
          )}
          <Text style={[type.h3, { flex: 1 }]} numberOfLines={2}>
            {outfit.name}
          </Text>
        </View>
        {outfit.occasion && <Text style={type.small}>{outfit.occasion}</Text>}
        <Text style={type.small}>{items.length} stukken</Text>
      </View>
      {onToggleFavorite && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={outfit.is_favorite ? "Verwijder uit favorieten" : "Markeer als favoriet"}
          onPress={onToggleFavorite}
          hitSlop={10}
          style={styles.heart}
        >
          <Feather name="heart" size={20} color={outfit.is_favorite ? colors.danger : colors.muted} />
        </Pressable>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    gap: space.md,
    padding: space.md,
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.line,
  },
  body: { flex: 1, gap: 4, justifyContent: "center" },
  titleRow: { flexDirection: "row", alignItems: "center", gap: space.sm },
  aiBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.chip,
    backgroundColor: colors.accentSoft,
  },
  aiText: { fontFamily: fonts.bodySemi, fontSize: 11, color: colors.accent },
  heart: { alignSelf: "flex-start", padding: 4 },
});
