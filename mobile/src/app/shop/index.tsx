import { useState } from "react";
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button } from "@/components/Button";
import { EmptyState } from "@/components/EmptyState";
import { ScreenHeader } from "@/components/ScreenHeader";
import { ShopCard } from "@/components/ShopCard";
import { errorMessage, shopSuggestions, type ShopSource } from "@/lib/api";
import { useShopItems } from "@/lib/data";
import { SEASON_LABELS, currentSeason } from "@/lib/taxonomy";
import { colors, PAGE, space, type } from "@/lib/theme";

/** Overzicht van online winkelsuggesties die je kast aanvullen. */
export default function ShopSuggestions() {
  const { data: items, loading, reload } = useShopItems();
  const { width } = useWindowDimensions();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shopping, setShopping] = useState<ShopSource | null>(null);
  const cardWidth = (width - PAGE * 2 - space.md) / 2;

  async function refresh() {
    setBusy(true);
    setError(null);
    try {
      const res = await shopSuggestions({ season: SEASON_LABELS[currentSeason()], count: 6 });
      setShopping(res.shopping);
      await reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.root} edges={["bottom"]}>
      <FlatList
        data={items}
        keyExtractor={(i) => i.id}
        numColumns={2}
        columnWrapperStyle={{ gap: space.md }}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={false} onRefresh={reload} tintColor={colors.ink} />}
        ListHeaderComponent={
          <View style={styles.header}>
            <ScreenHeader eyebrow={`${items.length} suggesties · ${SEASON_LABELS[currentSeason()]}`} title="Uit de winkel" />
            <Text style={type.small}>
              Stukken die je nog niet hebt, gekozen omdat ze veel combinaties met je eigen kleding mogelijk maken. Tik
              op een stuk voor outfits en om het virtueel te passen.
            </Text>
            <Button
              label={busy ? "Zoeken…" : items.length ? "Nieuwe suggesties zoeken" : "Zoek aanvullingen online"}
              icon="shop"
              onPress={refresh}
              loading={busy}
            />
            {shopping === "links" && (
              <Text style={type.small}>Zet een gratis SerpApi-sleutel aan voor productfoto&apos;s en passen.</Text>
            )}
            {error && <Text style={[type.small, { color: colors.danger }]}>{error}</Text>}
          </View>
        }
        renderItem={({ item }) => <ShopCard item={item} width={cardWidth} />}
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator style={{ marginTop: space.xxl }} color={colors.ink} />
          ) : (
            <EmptyState
              icon="shop"
              title="Nog geen suggesties"
              text="Laat Closeth online zoeken naar stukken die goed bij je kast passen."
            />
          )
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  list: { paddingHorizontal: PAGE, gap: space.xl, paddingBottom: space.xxxl },
  header: { gap: space.lg, paddingTop: space.sm, paddingBottom: space.sm },
});
