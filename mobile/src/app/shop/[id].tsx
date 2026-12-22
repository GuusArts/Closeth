import * as Linking from "expo-linking";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "@/components/Button";
import { Chip } from "@/components/Chip";
import { ChipRow } from "@/components/ChipRow";
import { IconButton } from "@/components/IconButton";
import { ItemImage } from "@/components/ItemImage";
import { OutfitCard } from "@/components/OutfitCard";
import { SectionHeader } from "@/components/SectionHeader";
import { ShopBadge } from "@/components/ShopBadge";
import { OUTFIT_SELECT, errorMessage, formatPrice, generateOutfits, markOwned, removeSuggestion } from "@/lib/api";
import { useItem } from "@/lib/data";
import { CATEGORY_ICONS, SEASON_ICONS } from "@/lib/icons";
import { supabase } from "@/lib/supabase";
import { CATEGORY_SINGULAR, SEASON_LABELS, currentSeason } from "@/lib/taxonomy";
import { colors, PAGE, radius, space, type } from "@/lib/theme";
import type { Outfit } from "@/lib/types";

/** Productdetail van een online winkelsuggestie, met outfits uit je eigen kast eromheen. */
export default function ShopItem() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: item, loading } = useItem(id);
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const [outfits, setOutfits] = useState<Outfit[]>([]);
  const [outfitsLoading, setOutfitsLoading] = useState(false);
  const [outfitsError, setOutfitsError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"owned" | "delete" | null>(null);

  const loadOutfits = useCallback(async () => {
    if (!id) return;
    setOutfitsLoading(true);
    setOutfitsError(null);
    try {
      const res = await generateOutfits({ anchor_item_id: id, season: SEASON_LABELS[currentSeason()], count: 3 });
      const ids = res.outfits.map((o) => o.id);
      const { data } = await supabase.from("outfits").select(OUTFIT_SELECT).in("id", ids);
      const fresh = ((data ?? []) as unknown as Outfit[]).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
      setOutfits((prev) => [...fresh, ...prev]);
    } catch (err) {
      setOutfitsError(errorMessage(err));
    } finally {
      setOutfitsLoading(false);
    }
  }, [id]);

  // Bij openen: bestaande outfits met dit stuk tonen, anders er meteen een paar maken.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!id) return;
      const { data: links } = await supabase.from("outfit_items").select("outfit_id").eq("item_id", id);
      const ids = (links ?? []).map((l) => l.outfit_id as string);
      if (cancelled) return;
      if (ids.length) {
        const { data } = await supabase
          .from("outfits")
          .select(OUTFIT_SELECT)
          .in("id", ids)
          .order("created_at", { ascending: false });
        if (!cancelled) setOutfits((data ?? []) as unknown as Outfit[]);
      } else {
        loadOutfits();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, loadOutfits]);

  if (loading && !item) return <ActivityIndicator style={{ marginTop: 80 }} color={colors.ink} />;
  if (!item) return <Text style={[type.body, { padding: space.xl }]}>Suggestie niet gevonden.</Text>;

  const price = formatPrice(item);
  const heroHeight = Math.min((width - PAGE * 2) * (4 / 3), 460);

  async function buy() {
    if (!item) return;
    setBusy("owned");
    try {
      await markOwned(item.id);
      router.replace({ pathname: "/item/[id]", params: { id: item.id } });
    } catch (err) {
      Alert.alert("Opslaan mislukt", errorMessage(err));
      setBusy(null);
    }
  }

  function confirmDelete() {
    Alert.alert("Suggestie verwijderen?", "Outfits met dit stuk worden ook verwijderd.", [
      { text: "Annuleren", style: "cancel" },
      {
        text: "Verwijderen",
        style: "destructive",
        onPress: async () => {
          if (!item) return;
          setBusy("delete");
          try {
            // Outfits die op dit winkelstuk leunen hebben zonder het geen zin meer.
            const ids = outfits.map((o) => o.id);
            if (ids.length) await supabase.from("outfits").delete().in("id", ids);
            await removeSuggestion(item);
            router.back();
          } catch (err) {
            Alert.alert("Verwijderen mislukt", errorMessage(err));
            setBusy(null);
          }
        },
      },
    ]);
  }

  return (
    <ScrollView style={styles.root} contentContainerStyle={{ paddingBottom: insets.bottom + space.xxxl }}>
      <View style={[styles.heroWrap, { paddingTop: insets.top + space.sm }]}>
        <View style={[styles.hero, { height: heroHeight }]}>
          <ItemImage
            path={item.image_path}
            color={item.primary_color}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            accessibilityLabel={item.shop_title ?? item.name ?? "Product"}
          />
          <View style={styles.heroBar}>
            <IconButton variant="glass" icon="back" accessibilityLabel="Terug" onPress={() => router.back()} />
          </View>
          <View style={styles.heroBadge}>
            <ShopBadge source={item.shop_source} onImage />
          </View>
        </View>
      </View>

      <View style={styles.body}>
        <View style={styles.titleBlock}>
          <Text style={type.eyebrow}>{item.category ? CATEGORY_SINGULAR[item.category] : "Online gevonden"}</Text>
          <Text style={type.display} accessibilityRole="header">
            {item.name ?? "Kledingstuk"}
          </Text>
          {(item.shop_title || price) && (
            <View style={styles.productRow}>
              {item.shop_title ? (
                <Text style={[type.small, { flex: 1 }]} numberOfLines={2}>
                  {item.shop_title}
                </Text>
              ) : (
                <View style={{ flex: 1 }} />
              )}
              {price ? <Text style={styles.price}>{price}</Text> : null}
            </View>
          )}
        </View>

        {item.reasoning && (
          <View style={styles.reason}>
            <Text style={type.label}>Waarom dit past</Text>
            <Text style={[type.body, { color: colors.inkSoft }]}>{item.reasoning}</Text>
          </View>
        )}

        <ChipRow wrap>
          {item.category && <Chip icon={CATEGORY_ICONS[item.category]} label={CATEGORY_SINGULAR[item.category]} />}
          {item.seasons.map((s) => (
            <Chip key={s} icon={SEASON_ICONS[s]} label={SEASON_LABELS[s]} />
          ))}
          {item.materials.map((m) => (
            <Chip key={`m-${m}`} label={m} />
          ))}
          {item.colors.map((c) => (
            <Chip key={`c-${c}`} label={c} />
          ))}
        </ChipRow>

        {item.shop_url && (
          <Button
            label={item.shop_title ? "Bekijk in winkel" : "Zoek online"}
            icon="external"
            size="lg"
            style={{ marginTop: space.xl }}
            onPress={() => Linking.openURL(item.shop_url!)}
          />
        )}
        {!item.image_path && (
          <Text style={[type.small, { marginTop: space.md }]}>
            Zonder productfoto kan dit stuk niet virtueel gepast worden. Zet een gratis SerpApi-sleutel aan voor
            productfoto&apos;s.
          </Text>
        )}

        <SectionHeader title="Outfits met dit stuk" />
        <View style={{ gap: space.md }}>
          {outfits.map((o) => (
            <OutfitCard key={o.id} outfit={o} />
          ))}
          {outfitsLoading && (
            <View style={styles.loadingRow}>
              <ActivityIndicator color={colors.ink} />
              <Text style={type.small}>Outfits samenstellen met je eigen kleding…</Text>
            </View>
          )}
          {outfitsError && <Text style={[type.small, { color: colors.danger }]}>{outfitsError}</Text>}
          {!outfitsLoading && outfits.length > 0 && (
            <Text style={type.small}>Open een outfit en kies &quot;Pas deze outfit&quot; om hem virtueel te passen.</Text>
          )}
        </View>
        <Button
          label="Meer outfits"
          icon="generate"
          variant="secondary"
          onPress={loadOutfits}
          loading={outfitsLoading}
          style={{ marginTop: space.lg }}
        />

        <View style={styles.secondary}>
          <Button label="Gekocht – toevoegen aan kast" icon="check" variant="secondary" onPress={buy} loading={busy === "owned"} />
          <Button label="Verwijderen" variant="danger" icon="delete" onPress={confirmDelete} loading={busy === "delete"} />
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  heroWrap: { paddingHorizontal: PAGE },
  hero: { borderRadius: radius.hero, overflow: "hidden", backgroundColor: colors.surfaceAlt },
  heroBar: { position: "absolute", left: space.md, top: space.md },
  heroBadge: { position: "absolute", left: space.md, bottom: space.md, right: space.md },
  body: { paddingHorizontal: PAGE },
  titleBlock: { gap: space.sm, marginTop: space.xl, marginBottom: space.lg },
  productRow: { flexDirection: "row", alignItems: "flex-start", gap: space.md },
  price: { ...type.h2 },
  reason: {
    gap: space.sm,
    marginBottom: space.lg,
    padding: space.lg,
    borderRadius: radius.card,
    backgroundColor: colors.smartSoft,
  },
  loadingRow: { flexDirection: "row", alignItems: "center", gap: space.md, paddingVertical: space.md },
  secondary: { gap: space.md, marginTop: space.xxl },
});
