import { Feather } from "@expo/vector-icons";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { Button } from "@/components/Button";
import { ItemImage } from "@/components/ItemImage";
import { OutfitCollage } from "@/components/OutfitCollage";
import { Screen } from "@/components/Screen";
import { SectionHeader } from "@/components/SectionHeader";
import { useOutfit } from "@/lib/data";
import { deleteOutfit, setFavorite } from "@/lib/outfits";
import { CATEGORY_SINGULAR } from "@/lib/taxonomy";
import { colors, fonts, radius, space, type } from "@/lib/theme";
import { outfitItems } from "@/lib/types";

export default function OutfitDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: outfit, loading, reload } = useOutfit(id);
  const { width } = useWindowDimensions();

  if (loading && !outfit) return <ActivityIndicator style={{ marginTop: 80 }} color={colors.accent} />;
  if (!outfit) return <Text style={[type.body, { padding: space.xl }]}>Outfit niet gevonden.</Text>;

  const items = outfitItems(outfit);

  function confirmDelete() {
    Alert.alert("Outfit verwijderen?", "Je kledingstukken blijven gewoon in je kast.", [
      { text: "Annuleren", style: "cancel" },
      {
        text: "Verwijderen",
        style: "destructive",
        onPress: async () => {
          await deleteOutfit(id);
          router.back();
        },
      },
    ]);
  }

  return (
    <Screen edges={["bottom"]}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={outfit.is_favorite ? "Verwijder uit favorieten" : "Markeer als favoriet"}
              hitSlop={10}
              onPress={async () => {
                await setFavorite(id, !outfit.is_favorite);
                reload();
              }}
            >
              <Feather name="heart" size={22} color={outfit.is_favorite ? colors.danger : colors.ink} />
            </Pressable>
          ),
        }}
      />
      <OutfitCollage items={items} size={width - space.lg * 2} style={{ marginTop: space.sm }} />

      <View style={styles.titleBlock}>
        {outfit.source === "ai" && (
          <View style={styles.aiBadge}>
            <Feather name="zap" size={12} color={colors.accent} />
            <Text style={styles.aiText}>Door AI samengesteld</Text>
          </View>
        )}
        <Text style={type.title}>{outfit.name}</Text>
        {(outfit.occasion || outfit.season) && (
          <Text style={type.small}>{[outfit.occasion, outfit.season].filter(Boolean).join(" · ")}</Text>
        )}
      </View>

      {outfit.reasoning && (
        <View style={styles.reason}>
          <Text style={type.label}>Waarom dit werkt</Text>
          <Text style={type.body}>{outfit.reasoning}</Text>
        </View>
      )}

      <Button
        label="Pas deze outfit"
        icon="user-check"
        size="lg"
        style={{ marginTop: space.xl }}
        onPress={() => router.push({ pathname: "/tryon/[outfitId]", params: { outfitId: id } })}
      />

      <SectionHeader title={`Stukken (${items.length})`} />
      <View style={{ gap: space.sm }}>
        {items.map((item) => (
          <Pressable
            key={item.id}
            accessibilityRole="button"
            accessibilityLabel={item.name ?? "Kledingstuk"}
            onPress={() => router.push({ pathname: "/item/[id]", params: { id: item.id } })}
            style={styles.itemRow}
          >
            <ItemImage path={item.image_path} style={styles.thumb} />
            <View style={{ flex: 1 }}>
              <Text style={type.bodyMedium} numberOfLines={1}>
                {item.name ?? "Kledingstuk"}
              </Text>
              <Text style={type.small}>{item.category ? CATEGORY_SINGULAR[item.category] : ""}</Text>
            </View>
            <Feather name="chevron-right" size={18} color={colors.muted} />
          </Pressable>
        ))}
      </View>

      <Button label="Outfit verwijderen" icon="trash-2" variant="danger" onPress={confirmDelete} style={{ marginTop: space.xxl }} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  titleBlock: { gap: space.xs, marginTop: space.xl },
  aiBadge: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.chip,
    backgroundColor: colors.accentSoft,
    marginBottom: space.xs,
  },
  aiText: { fontFamily: fonts.bodySemi, fontSize: 12, color: colors.accent },
  reason: {
    gap: space.sm,
    marginTop: space.lg,
    padding: space.lg,
    borderRadius: radius.card,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  itemRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    padding: space.sm,
    borderRadius: radius.card,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  thumb: { width: 52, height: 68, borderRadius: 10 },
});
