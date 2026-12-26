import { router, useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ProfileButton } from "@/components/ProfileButton";
import { ScreenHeader } from "@/components/ScreenHeader";
import { Segments } from "@/components/Segments";
import { WornDays } from "@/components/WornDays";
import { useTabBarSpace } from "@/lib/layout";
import { Button } from "@/components/Button";
import { Chip } from "@/components/Chip";
import { ChipRow } from "@/components/ChipRow";
import { EmptyState } from "@/components/EmptyState";
import { OutfitCard } from "@/components/OutfitCard";
import { useOutfits } from "@/lib/data";
import { setFavorite } from "@/lib/outfits";
import { colors, PAGE, space } from "@/lib/theme";

const VIEWS = [{ key: "saved", label: "Bewaard" }, { key: "worn", label: "Gedragen" }] as const;

/** Wat je bewaarde, en wat je per dag droeg. */
export default function Outfits() {
  // Vanaf Start ga je meteen naar wat je droeg, of naar wat je bewaarde.
  const { toon, t } = useLocalSearchParams<{ toon?: string; t?: string }>(), asked = toon && toon + t;
  const [view, setView] = useState<(typeof VIEWS)[number]["key"]>("saved"), [shown, setShown] = useState<string>();
  if (asked !== shown) {
    setShown(asked);
    setView(toon === "gedragen" ? "worn" : "saved");
  }
  const { data: outfits, loading, reload } = useOutfits();
  const [loved, setLoved] = useState(false);
  const tabSpace = useTabBarSpace();
  const card = (useWindowDimensions().width - PAGE * 2 - space.md) / 2;

  const visible = useMemo(() => (loved ? outfits.filter((o) => o.is_favorite) : outfits), [outfits, loved]);

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <FlatList
        data={view === "saved" ? visible : []}
        keyExtractor={(o) => o.id}
        numColumns={2}
        columnWrapperStyle={{ gap: space.md }}
        contentContainerStyle={[styles.list, { paddingBottom: tabSpace }]}
        refreshControl={<RefreshControl refreshing={false} onRefresh={reload} tintColor={colors.ink} />}
        ListHeaderComponent={
          <View style={styles.header}>
            <ScreenHeader title="Outfits" sub={outfits.length ? `${outfits.length} bewaard` : undefined} right={<ProfileButton />} />
            <Segments options={VIEWS} value={view} onChange={setView} />
            {view === "saved" && outfits.some((o) => o.is_favorite) && (
              <ChipRow>
                <Chip label="Alles" selected={!loved} onPress={() => setLoved(false)} />
                <Chip label="Favorieten" selected={loved} onPress={() => setLoved(true)} />
              </ChipRow>
            )}
          </View>
        }
        renderItem={({ item }) => (
          <OutfitCard
            outfit={item}
            width={card}
            onToggleFavorite={async () => {
              await setFavorite(item.id, !item.is_favorite);
              reload();
            }}
          />
        )}
        ListEmptyComponent={
          view === "worn" ? (
            <WornDays />
          ) : loading ? (
            <ActivityIndicator style={{ marginTop: space.xxl }} color={colors.ink} />
          ) : (
            <EmptyState
              icon="outfits"
              title="Nog geen outfits bewaard"
              text="Hangt er iets moois aan het rek? Bewaar het met het vlaggetje bovenaan. Dan vind je het hier terug."
              action={<Button label="Naar het rek" icon="wardrobe" onPress={() => router.navigate("/rek")} />}
            />
          )
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  list: { paddingHorizontal: PAGE, gap: space.xl },
  header: { gap: space.lg },
});
