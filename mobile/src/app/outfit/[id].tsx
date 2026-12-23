import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AiBadge } from "@/components/AiBadge";
import { Button } from "@/components/Button";
import { FitCard } from "@/components/FitCard";
import { IconButton } from "@/components/IconButton";
import { Cutout } from "@/components/Cutout";
import { OutfitStage } from "@/components/OutfitStage";
import { SectionHeader } from "@/components/SectionHeader";
import { ShopBadge } from "@/components/ShopBadge";
import { VerdictRow } from "@/components/VerdictRow";
import { errorMessage, formatPrice } from "@/lib/api";
import { localDay, unwear, wear } from "@/lib/daily";
import { useOutfit, useTaste } from "@/lib/data";
import { deleteOutfit, setFavorite } from "@/lib/outfits";
import { CATEGORY_SINGULAR } from "@/lib/taxonomy";
import { colors, PAGE, radius, space, type } from "@/lib/theme";
import { outfitItems } from "@/lib/types";
import { Icon } from "@/components/Icon";

export default function OutfitDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: outfit, loading, reload } = useOutfit(id);
  const { data: taste, reload: reloadTaste } = useTaste();
  const [noting, setNoting] = useState(false);
  const insets = useSafeAreaInsets();

  if (loading && !outfit) return <ActivityIndicator style={{ marginTop: 80 }} color={colors.ink} />;
  if (!outfit) return <Text style={[type.body, { padding: space.xl }]}>Outfit niet gevonden.</Text>;

  const items = outfitItems(outfit);
  // Een stuk uit de winkel kun je nog niet dragen.
  const wearable = items.filter((i) => i.owned !== false);
  const today = wearable.length > 0 && wearable.every((i) => i.last_worn === localDay());

  async function noteWear() {
    setNoting(true);
    try {
      const ids = wearable.map((i) => i.id);
      await (today ? unwear(ids) : wear(ids, id));
      await reload();
    } catch (err) {
      Alert.alert("Noteren mislukt", errorMessage(err));
    } finally {
      setNoting(false);
    }
  }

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
      <View style={styles.hero}>
        <OutfitStage
          items={items}
          top={insets.top}
          score={outfit.score ?? undefined}
          loved={outfit.is_favorite}
          onChange={() => router.push({ pathname: "/rondom", params: { ids: items.map((i) => i.id).join(",") } })}
        />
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

        <FitCard items={items} outfitId={id} />

        <View style={{ marginTop: space.xl }}>
          <VerdictRow items={items} taste={taste} onChange={reloadTaste} />
        </View>

        {wearable.length === items.length && (
          <Button
            label={today ? "Vandaag aan, tik om te wissen" : "Dit draag ik vandaag"}
            icon={today ? "check" : "log"}
            variant={today ? "secondary" : "primary"}
            onPress={noteWear}
            loading={noting}
            style={{ marginTop: space.xl }}
          />
        )}
        <Button
          label="Pas deze outfit"
          icon="tryon"
          variant="secondary"
          style={{ marginTop: space.md }}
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
              <View style={styles.thumb}>
                <Cutout item={item} width={48} height={60} />
              </View>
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
    backgroundColor: colors.pink,
    overflow: "hidden",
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
  thumb: { width: 56, height: 68, borderRadius: radius.sm, backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" },
  shopMeta: { flexDirection: "row", alignItems: "center", gap: space.sm, flexWrap: "wrap" },
});
