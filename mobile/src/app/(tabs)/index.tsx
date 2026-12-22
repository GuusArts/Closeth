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
import { ScreenHeader } from "@/components/ScreenHeader";
import { useAboveTabBar, useTabBarSpace } from "@/lib/layout";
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
  currentSeason,
  type Category,
  type Season,
} from "@/lib/taxonomy";
import { colors, fonts, PAGE, radius, space } from "@/lib/theme";
import type { ClothingItem } from "@/lib/types";
import { Icon } from "@/components/Icon";
import { CATEGORY_ICONS, SEASON_ICONS } from "@/lib/icons";

export default function Wardrobe() {
  const { data: items, loading, reload } = useItems();
  const [category, setCategory] = useState<Category | null>(null);
  const [season, setSeason] = useState<Season | null>(null);
  const [query, setQuery] = useState("");
  const { width } = useWindowDimensions();
  const cardWidth = (width - PAGE * 2 - space.lg) / 2;
  const tabSpace = useTabBarSpace();
  const fabBottom = useAboveTabBar();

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
      <ScreenHeader
        eyebrow={`${items.length} ${items.length === 1 ? "stuk" : "stukken"} · ${SEASON_LABELS[currentSeason()]}`}
        title="Mijn kast"
      />

      <View style={styles.search}>
        <Icon name="search" size={19} color={colors.muted} />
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
            icon={CATEGORY_ICONS[c]}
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
            icon={SEASON_ICONS[s]}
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
        columnWrapperStyle={{ gap: space.lg }}
        contentContainerStyle={[styles.list, { paddingBottom: tabSpace + 60 }]}
        ListHeaderComponent={header}
        refreshControl={<RefreshControl refreshing={false} onRefresh={reload} tintColor={colors.ink} />}
        renderItem={({ item }) => <ItemCard item={item} width={cardWidth} />}
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator style={{ marginTop: space.xxl }} color={colors.ink} />
          ) : items.length === 0 ? (
            <EmptyState
              icon="wardrobe"
              title="Je kast is nog leeg"
              text="Fotografeer je eerste kledingstuk. Closeth herkent vanzelf wat het is en welke kleur het heeft."
              action={<Button label="Kledingstuk toevoegen" icon="add" onPress={() => router.push("/add-item")} />}
            />
          ) : (
            <EmptyState icon="noResults" title="Niets gevonden" text="Pas je filters of zoekterm aan." />
          )
        }
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Kledingstuk toevoegen"
        onPress={() => router.push("/add-item")}
        style={({ pressed }) => [styles.fab, { bottom: fabBottom }, pressed && { opacity: 0.9 }]}
      >
        <Icon name="add" size={26} color={colors.onInk} weight="regular" />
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
            <StatusBadge status={item.ai_status} onImage />
          </View>
        )}
      </View>
      <Text style={styles.cardTitle} numberOfLines={1}>
        {item.name ?? "Nieuw kledingstuk"}
      </Text>
      {subtitle ? (
        <Text style={styles.cardMeta} numberOfLines={1}>
          {subtitle}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  list: { paddingHorizontal: PAGE, gap: space.xl },
  header: { gap: space.lg, paddingTop: space.sm, paddingBottom: space.sm },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    minHeight: 50,
    paddingHorizontal: space.lg,
    borderRadius: radius.button,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  searchInput: { flex: 1, fontFamily: fonts.body, fontSize: 15, color: colors.ink, paddingVertical: 10 },
  card: { gap: 2 },
  cardTitle: { fontFamily: fonts.bodyMedium, fontSize: 14, color: colors.ink, marginTop: space.sm },
  cardMeta: { fontFamily: fonts.body, fontSize: 12, lineHeight: 16, color: colors.muted },
  badge: { position: "absolute", top: 10, left: 10 },
  fab: {
    position: "absolute",
    right: PAGE,
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
});
