import { router } from "expo-router";
import { useMemo, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ScreenHeader } from "@/components/ScreenHeader";
import { useTabBarSpace } from "@/lib/layout";
import { Button } from "@/components/Button";
import { Chip } from "@/components/Chip";
import { ChipRow } from "@/components/ChipRow";
import { EmptyState } from "@/components/EmptyState";
import { OutfitCard } from "@/components/OutfitCard";
import { useOutfits } from "@/lib/data";
import { setFavorite } from "@/lib/outfits";
import { colors, PAGE, space, type } from "@/lib/theme";

type Filter = "all" | "manual" | "ai" | "favorites";

const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "Alles" },
  { key: "manual", label: "Mijn outfits" },
  { key: "ai", label: "AI" },
  { key: "favorites", label: "Favorieten" },
];

export default function Outfits() {
  const { data: outfits, loading, reload } = useOutfits();
  const [filter, setFilter] = useState<Filter>("all");
  const tabSpace = useTabBarSpace();

  const visible = useMemo(
    () =>
      outfits.filter((o) =>
        filter === "all" ? true : filter === "favorites" ? o.is_favorite : o.source === filter,
      ),
    [outfits, filter],
  );

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <FlatList
        data={visible}
        keyExtractor={(o) => o.id}
        contentContainerStyle={[styles.list, { paddingBottom: tabSpace + 40 }]}
        refreshControl={<RefreshControl refreshing={false} onRefresh={reload} tintColor={colors.ink} />}
        ListHeaderComponent={
          <View style={styles.header}>
            <ScreenHeader
              title={"Klaar om\nte dragen"}
              right={<Button label="Bedenk" icon="ai" variant="smart" onPress={() => router.push("/outfit/generate")} />}
            />
            <View style={styles.links}>
              <Pressable accessibilityRole="button" hitSlop={12} onPress={() => router.push("/outfit/new")}>
                <Text style={styles.link}>zelf samenstellen</Text>
              </Pressable>
              <Pressable accessibilityRole="button" hitSlop={12} onPress={() => router.push("/shop")}>
                <Text style={styles.link}>aanvullen uit de winkel</Text>
              </Pressable>
            </View>
            <ChipRow>
              {FILTERS.map((f) => (
                <Chip key={f.key} label={f.label} selected={filter === f.key} onPress={() => setFilter(f.key)} />
              ))}
            </ChipRow>
          </View>
        }
        renderItem={({ item, index }) => (
          <OutfitCard
            outfit={item}
            index={index}
            stacked
            onToggleFavorite={async () => {
              await setFavorite(item.id, !item.is_favorite);
              reload();
            }}
          />
        )}
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator style={{ marginTop: space.xxl }} color={colors.ink} />
          ) : (
            <EmptyState
              icon="outfits"
              title="De stapel is nog leeg"
              text="Schuif een outfit bij elkaar aan de rail, of laat Closeth er een bedenken."
            />
          )
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  list: {},
  header: { gap: space.lg, paddingHorizontal: PAGE, paddingTop: space.sm, paddingBottom: space.xl },
  links: { flexDirection: "row", gap: space.xl },
  link: { ...type.eyebrow, color: colors.ink, textDecorationLine: "underline" },
});
