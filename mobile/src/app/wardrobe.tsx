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
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "@/components/Button";
import { Chip } from "@/components/Chip";
import { ChipRow } from "@/components/ChipRow";
import { EmptyState } from "@/components/EmptyState";
import { Cutout } from "@/components/Cutout";
import { ItemImage } from "@/components/ItemImage";
import { NudgeCard } from "@/components/NudgeCard";
import { StatusBadge } from "@/components/StatusBadge";
import { useItems } from "@/lib/data";
import { nudge } from "@/lib/nudge";
import { openQuick } from "@/lib/quick";
import { GROUPS, SPOTS } from "@/lib/rack";
import { SEASONS, SEASON_LABELS, type Season } from "@/lib/taxonomy";
import { colors, fonts, PAGE, radius, space, type } from "@/lib/theme";
import type { ClothingItem } from "@/lib/types";
import { Icon } from "@/components/Icon";
import { SEASON_ICONS } from "@/lib/icons";

const COLS = 3;
type Line = { key: string; label: string; count: number } | { key: string; items: ClothingItem[] };

/** Alle kleding, verdeeld per groep, met zoeken en seizoenen. */
export default function Wardrobe() {
  const { data: items, loading, reload } = useItems();
  const [season, setSeason] = useState<Season | null>(null);
  const [query, setQuery] = useState("");
  const { width } = useWindowDimensions();
  const cell = Math.floor((width - PAGE * 2 - space.sm * (COLS - 1)) / COLS);
  const insets = useSafeAreaInsets();

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (season && !item.seasons.includes(season)) return false;
      if (!q) return true;
      const hay = [item.name, item.subcategory, item.primary_color, item.brand, ...item.colors, ...item.materials]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [items, season, query]);

  // Per groep een kop met daaronder rijen van drie, in dezelfde volgorde als aan het rek.
  const lines = useMemo(() => {
    const sections: { label: string; items: ClothingItem[] }[] = SPOTS.map((spot) => ({ label: GROUPS[spot].label, items: filtered.filter((i) => GROUPS[spot].categories.includes(i.category ?? "")) }));
    sections.push({ label: "Nog niet herkend", items: filtered.filter((i) => !i.category) });
    return sections
      .filter((s) => s.items.length > 0)
      .flatMap((s): Line[] => [
        { key: s.label, label: s.label, count: s.items.length },
        ...Array.from({ length: Math.ceil(s.items.length / COLS) }, (_, r) => ({ key: s.items[r * COLS].id, items: s.items.slice(r * COLS, r * COLS + COLS) })),
      ]);
  }, [filtered]);

  // Hangt er nog weinig, dan staat hier wat er mist.
  const tip = loading ? null : nudge(items);
  const header = (
    <View style={styles.header}>
      <View style={styles.search}>
        <Icon name="search" size={19} color={colors.muted} weight="regular" />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Zoek op kleur, stof of merk"
          placeholderTextColor={colors.muted}
          style={styles.searchInput}
          accessibilityLabel="Zoek in je kast"
          returnKeyType="search"
        />
      </View>
      <ChipRow>
        {SEASONS.map((s) => (
          <Chip key={s} icon={SEASON_ICONS[s]} label={SEASON_LABELS[s]} selected={season === s} onPress={() => setSeason(season === s ? null : s)} />
        ))}
      </ChipRow>
      {tip && items.length > 0 && !query && !season && <NudgeCard nudge={tip} style={{ marginTop: space.xs }} />}
    </View>
  );

  return (
    <View style={styles.root}>
      <FlatList
        data={lines}
        keyExtractor={(line) => line.key}
        contentContainerStyle={{ paddingBottom: insets.bottom + 100 }}
        ListHeaderComponent={header}
        refreshControl={<RefreshControl refreshing={false} onRefresh={reload} tintColor={colors.ink} />}
        renderItem={({ item: line }) =>
          "label" in line ? (
            <View style={styles.group}>
              <Text style={type.h2} accessibilityRole="header">
                {line.label}
              </Text>
              <Text style={type.small}>{line.count}</Text>
            </View>
          ) : (
            <View style={styles.row}>
              {line.items.map((item) => (
                <ItemCard key={item.id} item={item} width={cell} />
              ))}
            </View>
          )
        }
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator style={{ marginTop: space.xxl }} color={colors.ink} />
          ) : items.length === 0 ? (
            <EmptyState
              icon="wardrobe"
              title={tip!.title}
              text={tip!.text}
              action={<Button label={tip!.label} icon="search" onPress={() => openQuick()} />}
            />
          ) : (
            <EmptyState icon="noResults" title="Niets gevonden" text="Pas je filters of zoekterm aan." />
          )
        }
      />
      {items.length > 0 && (
        <Pressable accessibilityRole="button" accessibilityLabel="Kleding ophangen" onPress={() => openQuick()} style={({ pressed }) => [styles.fab, { bottom: insets.bottom + space.xl }, pressed && { transform: [{ scale: 0.94 }] }]}>
          <Icon name="add" size={24} color={colors.onInk} weight="bold" />
        </Pressable>
      )}
    </View>
  );
}

function ItemCard({ item, width }: { item: ClothingItem; width: number }) {
  const height = Math.round(width * 1.24);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={item.name ?? "Kledingstuk"}
      onPress={() => router.push({ pathname: "/item/[id]", params: { id: item.id } })}
      style={({ pressed }) => [{ width, gap: 6 }, pressed && { transform: [{ scale: 0.97 }] }]}
    >
      {item.cutout_path ? (
        <View style={[styles.tile, { width, height }]}>
          <Cutout item={item} width={width - 20} height={height - 20} />
        </View>
      ) : (
        <ItemImage path={item.image_path} style={{ width, height, borderRadius: radius.card }} />
      )}
      {item.ai_status !== "done" && (
        <View style={styles.badge}>
          <StatusBadge status={item.ai_status} onImage />
        </View>
      )}
      <Text style={styles.name} numberOfLines={1}>
        {item.name ?? "Nieuw stuk"}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: { gap: space.md, paddingHorizontal: PAGE, paddingTop: space.sm },
  search: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 50, paddingHorizontal: space.lg, borderRadius: radius.card, backgroundColor: colors.surface },
  searchInput: { flex: 1, minWidth: 0, fontFamily: fonts.body, fontSize: 16, color: colors.ink, paddingVertical: 10 },
  group: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", marginHorizontal: PAGE, marginTop: space.xl, marginBottom: space.md, paddingTop: space.md, borderTopWidth: 1, borderColor: colors.ink },
  row: { flexDirection: "row", gap: space.sm, paddingHorizontal: PAGE, marginBottom: space.lg },
  tile: { borderRadius: radius.card, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
  name: { fontFamily: fonts.bodyMedium, fontSize: 13, lineHeight: 18, color: colors.ink },
  badge: { position: "absolute", top: 6, left: 6 },
  fab: { position: "absolute", right: PAGE, width: 56, height: 56, borderRadius: radius.card, backgroundColor: colors.ink, alignItems: "center", justifyContent: "center", boxShadow: "0 8px 24px rgba(17,17,17,0.24)" },
});
