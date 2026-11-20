import { router } from "expo-router";
import { useMemo, useState } from "react";
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button } from "@/components/Button";
import { Chip } from "@/components/Chip";
import { ChipRow } from "@/components/ChipRow";
import { EmptyState } from "@/components/EmptyState";
import { OutfitCard } from "@/components/OutfitCard";
import { useOutfits } from "@/lib/data";
import { setFavorite } from "@/lib/outfits";
import { colors, space, type } from "@/lib/theme";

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
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={false} onRefresh={reload} tintColor={colors.accent} />}
        ListHeaderComponent={
          <View style={styles.header}>
            <Text style={type.title} accessibilityRole="header">
              Outfits
            </Text>
            <View style={styles.actions}>
              <Button label="Zelf samenstellen" icon="edit-3" variant="secondary" onPress={() => router.push("/outfit/new")} style={{ flex: 1 }} />
              <Button label="Genereer met AI" icon="zap" onPress={() => router.push("/outfit/generate")} style={{ flex: 1 }} />
            </View>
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
            <ActivityIndicator style={{ marginTop: space.xxl }} color={colors.accent} />
          ) : (
            <EmptyState
              icon="layers"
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
  list: { paddingHorizontal: space.lg, paddingBottom: space.xxl, gap: space.md },
  header: { gap: space.lg, paddingTop: space.lg, paddingBottom: space.sm },
  actions: { flexDirection: "row", gap: space.md },
});
