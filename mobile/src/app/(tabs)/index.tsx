import { Feather } from "@expo/vector-icons";
import { router } from "expo-router";
import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button } from "@/components/Button";
import { Chip } from "@/components/Chip";
import { ChipRow } from "@/components/ChipRow";
import { EmptyState } from "@/components/EmptyState";
import { ItemImage } from "@/components/ItemImage";
import { StatusBadge } from "@/components/StatusBadge";
import { useItems } from "@/lib/data";
import {
  CATEGORIES,
  CATEGORY_LABELS,
  SEASONS,
  SEASON_LABELS,
  type Category,
  type Season,
} from "@/lib/taxonomy";
import { colors, fonts, radius, space, type } from "@/lib/theme";
import type { ClothingItem } from "@/lib/types";

export default function Wardrobe() {
  const { data: items, loading, reload } = useItems();
  const [category, setCategory] = useState<Category | null>(null);
  const [season, setSeason] = useState<Season | null>(null);
  const [query, setQuery] = useState("");
  const { width } = useWindowDimensions();
  const cardWidth = (width - space.lg * 2 - space.md) / 2;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (category && item.category !== category) return false;
      if (season && !item.seasons.includes(season)) return false;
      if (!q) return true;
      const hay = [item.name, item.subcategory, item.primary_color, item.brand, ...item.colors, ...item.materials]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [items, category, season, query]);

  const header = (
    <View style={styles.header}>
      <View style={styles.titleRow}>
        <View>
          <Text style={type.title} accessibilityRole="header">
            Mijn kast
          </Text>
          <Text style={type.small}>{items.length} kledingstukken</Text>
        </View>
      </View>

      <View style={styles.search}>
        <Feather name="search" size={18} color={colors.muted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Zoek op kleur, materiaal, merk…"
          placeholderTextColor={colors.muted}
          style={styles.searchInput}
          accessibilityLabel="Zoek in je kast"
          returnKeyType="search"
        />
      </View>

      <ChipRow>
        <Chip label="Alles" selected={!category} onPress={() => setCategory(null)} />
        {CATEGORIES.map((c) => (
          <Chip
            key={c}
            label={CATEGORY_LABELS[c]}
            selected={category === c}
            onPress={() => setCategory(category === c ? null : c)}
          />
        ))}
      </ChipRow>
      <ChipRow>
        {SEASONS.map((s) => (
          <Chip
            key={s}
            label={SEASON_LABELS[s]}
            selected={season === s}
            onPress={() => setSeason(season === s ? null : s)}
          />
        ))}
      </ChipRow>
    </View>
  );

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        numColumns={2}
        columnWrapperStyle={{ gap: space.md }}
        contentContainerStyle={styles.list}
        ListHeaderComponent={header}
        refreshControl={<RefreshControl refreshing={false} onRefresh={reload} tintColor={colors.accent} />}
        renderItem={({ item }) => <ItemCard item={item} width={cardWidth} />}
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator style={{ marginTop: space.xxl }} color={colors.accent} />
          ) : items.length === 0 ? (
            <EmptyState
              icon="camera"
              title="Je kast is nog leeg"
              text="Fotografeer je eerste kledingstuk. De AI herkent categorie, kleur, materiaal en seizoen."
              action={<Button label="Kledingstuk toevoegen" icon="plus" onPress={() => router.push("/add-item")} />}
            />
          ) : (
            <EmptyState icon="filter" title="Niets gevonden" text="Pas je filters of zoekterm aan." />
          )
        }
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Kledingstuk toevoegen"
        onPress={() => router.push("/add-item")}
        style={({ pressed }) => [styles.fab, pressed && { opacity: 0.9 }]}
      >
        <Feather name="plus" size={26} color={colors.onAccent} />
      </Pressable>
    </SafeAreaView>
  );
}

function ItemCard({ item, width }: { item: ClothingItem; width: number }) {
  const subtitle = [item.subcategory, item.primary_color].filter(Boolean).join(" · ");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={item.name ?? "Kledingstuk"}
      onPress={() => router.push({ pathname: "/item/[id]", params: { id: item.id } })}
      style={[styles.card, { width }]}
    >
      <View>
        <ItemImage path={item.image_path} style={{ width, height: (width * 4) / 3, borderRadius: radius.card }} />
        {item.ai_status !== "done" && (
          <View style={styles.badge}>
            <StatusBadge status={item.ai_status} />
          </View>
        )}
      </View>
      <Text style={styles.cardTitle} numberOfLines={1}>
        {item.name ?? "Nieuw kledingstuk"}
      </Text>
      {subtitle ? (
        <Text style={type.small} numberOfLines={1}>
          {subtitle}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  list: { paddingHorizontal: space.lg, paddingBottom: 120, gap: space.lg },
  header: { gap: space.md, paddingTop: space.lg, paddingBottom: space.sm },
  titleRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end" },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    minHeight: 46,
    paddingHorizontal: space.md,
    borderRadius: radius.button,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  searchInput: { flex: 1, fontFamily: fonts.body, fontSize: 15, color: colors.ink, paddingVertical: 10 },
  card: { gap: 4 },
  cardTitle: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.ink, marginTop: 6 },
  badge: { position: "absolute", top: 8, left: 8 },
  fab: {
    position: "absolute",
    right: space.lg,
    bottom: space.xl,
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
});
