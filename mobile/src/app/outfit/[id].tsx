import { router, useLocalSearchParams } from "expo-router";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AiBadge } from "@/components/AiBadge";
import { Button } from "@/components/Button";
import { FitCard } from "@/components/FitCard";
import { IconButton } from "@/components/IconButton";
import { ItemImage } from "@/components/ItemImage";
import { OutfitCollage } from "@/components/OutfitCollage";
import { SectionHeader } from "@/components/SectionHeader";
import { ShopBadge } from "@/components/ShopBadge";
import { formatPrice } from "@/lib/api";
import { useOutfit } from "@/lib/data";
import { deleteOutfit, setFavorite } from "@/lib/outfits";
import { CATEGORY_SINGULAR } from "@/lib/taxonomy";
import { colors, PAGE, radius, space, type } from "@/lib/theme";
import { outfitItems } from "@/lib/types";
import { Icon } from "@/components/Icon";

export default function OutfitDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: outfit, loading, reload } = useOutfit(id);
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  if (loading && !outfit) return <ActivityIndicator style={{ marginTop: 80 }} color={colors.ink} />;
  if (!outfit) return <Text style={[type.body, { padding: space.xl }]}>Outfit niet gevonden.</Text>;

  const items = outfitItems(outfit);
  const collageSize = Math.min(width - PAGE * 2 - space.xxl, 340);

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
    <ScrollView style={styles.root} contentContainerStyle={{ paddingBottom: insets.bottom + space.xxxl }}>
      <View style={[styles.hero, { paddingTop: insets.top + space.xxxl + space.xl }]}>
        <OutfitCollage items={items} size={collageSize} />
        <View style={[styles.heroBar, { top: insets.top + space.sm }]}>
          <IconButton variant="glass" icon="back" accessibilityLabel="Terug" onPress={() => router.back()} />
          <IconButton
            variant="glass"
            icon="favorite"
            weight={outfit.is_favorite ? "fill" : "regular"}
            color={outfit.is_favorite ? colors.accent : colors.ink}
            accessibilityLabel={outfit.is_favorite ? "Verwijder uit favorieten" : "Markeer als favoriet"}
            onPress={async () => {
              await setFavorite(id, !outfit.is_favorite);
              reload();
            }}
          />
        </View>
      </View>

      <View style={styles.body}>
        <View style={styles.titleBlock}>
          {outfit.source === "ai" && <AiBadge label="Door AI samengesteld" />}
          <Text style={type.display} accessibilityRole="header">
            {outfit.name}
          </Text>
          {(outfit.occasion || outfit.season) && (
            <Text style={type.eyebrow}>{[outfit.occasion, outfit.season].filter(Boolean).join(" · ")}</Text>
          )}
        </View>

        {outfit.reasoning && (
          <View style={styles.reason}>
            <Text style={type.label}>Waarom dit werkt</Text>
            <Text style={[type.body, { color: colors.inkSoft }]}>{outfit.reasoning}</Text>
          </View>
        )}

        <FitCard itemIds={items.map((i) => i.id)} outfitId={id} />

        <Button
          label="Pas deze outfit"
          icon="tryon"
          size="lg"
          style={{ marginTop: space.xl }}
          onPress={() => router.push({ pathname: "/tryon/[outfitId]", params: { outfitId: id } })}
        />

        <SectionHeader title={`Stukken · ${items.length}`} />
        <View style={styles.list}>
          {items.map((item, i) => (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityLabel={item.name ?? "Kledingstuk"}
              onPress={() =>
                item.owned === false
                  ? router.push({ pathname: "/shop/[id]", params: { id: item.id } })
                  : router.push({ pathname: "/item/[id]", params: { id: item.id } })
              }
              style={[styles.itemRow, i < items.length - 1 && styles.itemDivider]}
            >
              <ItemImage path={item.image_path} category={item.category} style={styles.thumb} />
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={type.bodyMedium} numberOfLines={1}>
                  {item.name ?? "Kledingstuk"}
                </Text>
                {item.owned === false ? (
                  <View style={styles.shopMeta}>
                    <ShopBadge source={item.shop_source} />
                    {formatPrice(item) && <Text style={type.small}>{formatPrice(item)}</Text>}
                  </View>
                ) : (
                  <Text style={type.small}>{item.category ? CATEGORY_SINGULAR[item.category] : ""}</Text>
                )}
              </View>
              <Icon name="forward" size={18} color={colors.muted} />
            </Pressable>
          ))}
        </View>

        <Button label="Outfit verwijderen" variant="danger" onPress={confirmDelete} style={{ marginTop: space.xxl }} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  hero: {
    backgroundColor: colors.surfaceAlt,
    alignItems: "center",
    paddingBottom: space.xxl,
    borderBottomLeftRadius: radius.hero,
    borderBottomRightRadius: radius.hero,
  },
  heroBar: { position: "absolute", left: PAGE, right: PAGE, flexDirection: "row", justifyContent: "space-between" },
  body: { paddingHorizontal: PAGE },
  titleBlock: { gap: space.sm, marginTop: space.xl },
  reason: {
    gap: space.sm,
    marginTop: space.xl,
    padding: space.lg,
    borderRadius: radius.card,
    backgroundColor: colors.smartSoft,
  },
  list: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    paddingHorizontal: space.md,
  },
  itemRow: { flexDirection: "row", alignItems: "center", gap: space.md, paddingVertical: space.md },
  itemDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  thumb: { width: 48, height: 64, borderRadius: radius.sm },
  shopMeta: { flexDirection: "row", alignItems: "center", gap: space.sm, flexWrap: "wrap" },
});
