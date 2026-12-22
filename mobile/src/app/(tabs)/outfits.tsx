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
import { colors, PAGE, radius, space, type } from "@/lib/theme";
import { Icon } from "@/components/Icon";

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
  const aiCount = outfits.filter((o) => o.source === "ai").length;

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
        contentContainerStyle={[styles.list, { paddingBottom: tabSpace }]}
        refreshControl={<RefreshControl refreshing={false} onRefresh={reload} tintColor={colors.ink} />}
        ListHeaderComponent={
          <View style={styles.header}>
            <ScreenHeader eyebrow={`${outfits.length} outfits · ${aiCount} door AI`} title="Outfits" />
            <View style={styles.actions}>
              <Button label="Genereer met AI" icon="ai" onPress={() => router.push("/outfit/generate")} />
              <Button label="Zelf samenstellen" icon="compose" variant="secondary" onPress={() => router.push("/outfit/new")} />
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Aanvullen uit de winkel"
              onPress={() => router.push("/shop")}
              style={({ pressed }) => [styles.shopRow, pressed && { opacity: 0.9 }]}
            >
              <View style={styles.shopIcon}>
                <Icon name="shop" size={22} color={colors.accent} weight="light" />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={type.h3}>Aanvullen uit de winkel</Text>
                <Text style={type.small} numberOfLines={2}>
                  Online stukken die je kast aanvullen, met outfits om te passen
                </Text>
              </View>
              <Icon name="forward" size={18} color={colors.muted} />
            </Pressable>
            <ChipRow>
              {FILTERS.map((f) => (
                <Chip key={f.key} label={f.label} selected={filter === f.key} onPress={() => setFilter(f.key)} />
              ))}
            </ChipRow>
          </View>
        }
        renderItem={({ item }) => (
          <OutfitCard
            outfit={item}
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
              title="Nog geen outfits"
              text="Stel er zelf een samen of laat de AI combinaties maken uit je kast."
            />
          )
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  list: { paddingHorizontal: PAGE, gap: space.md },
  header: { gap: space.xl, paddingTop: space.sm, paddingBottom: space.md },
  actions: { gap: space.md },
  shopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    padding: space.md,
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  shopIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.accentSoft,
    alignItems: "center",
    justifyContent: "center",
  },
});
