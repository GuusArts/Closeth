import { router, useLocalSearchParams } from "expo-router";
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
import { Cutout } from "@/components/Cutout";
import { ItemImage } from "@/components/ItemImage";
import { JobTile } from "@/components/JobTile";
import { NudgeCard } from "@/components/NudgeCard";
import { ProfileButton } from "@/components/ProfileButton";
import { ScreenHeader } from "@/components/ScreenHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { Alert } from "@/lib/alert";
import { errorMessage } from "@/lib/api";
import { matches, listen } from "@/lib/ask";
import { setWash } from "@/lib/daily";
import { useItems } from "@/lib/data";
import { done } from "@/lib/feel";
import { useIntake } from "@/lib/intake";
import { useTabBarSpace } from "@/lib/layout";
import { plainName } from "@/lib/names";
import { nudge } from "@/lib/nudge";
import { openQuick } from "@/lib/quick";
import { GROUPS, SPOTS } from "@/lib/rack";
import { SEASONS, SEASON_LABELS, type Season } from "@/lib/taxonomy";
import { colors, fonts, PAGE, radius, space, type } from "@/lib/theme";
import type { ClothingItem } from "@/lib/types";
import { Icon } from "@/components/Icon";

const COLS = 3;
/** Vanaf zoveel stukken heb je er iets aan om op seizoen te kiezen. */
const MANY = 12;
type Line = { key: string; label: string; count: number } | { key: string; items: ClothingItem[] };

/** Je kast: alle kleding per groep, met zoeken, seizoenen en wat er in de was zit. */
export default function Closet() {
  // Een ander scherm kan hier meteen naar iets laten zoeken.
  const { q, was, t } = useLocalSearchParams<{ q?: string; was?: string; t?: string }>();
  const { data: items, loading, reload } = useItems();
  const [season, setSeason] = useState<Season | null>(null);
  const [query, setQuery] = useState(q ?? "");
  const [asked, setAsked] = useState(q);
  if (q !== asked) {
    setAsked(q);
    if (q !== undefined) setQuery(q);
  }
  const [washing, setWashing] = useState(false), [sent, setSent] = useState<string>();
  const wash = was && was + t;
  if (wash !== sent) {
    setSent(wash);
    setWashing(Boolean(was));
  }
  const { width } = useWindowDimensions();
  const cell = Math.floor((width - PAGE * 2 - space.sm * (COLS - 1)) / COLS);
  const tabSpace = useTabBarSpace();
  const laundry = items.filter((i) => i.in_wash);
  // De laatste is weer schoon: dan is er niets meer om op te filteren.
  const onlyWash = washing && laundry.length > 0;
  const pickSeason = items.length > MANY || season !== null;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    // "Zwarte truien" gaat over kleur en soort, ook als het zo niet in de naam staat.
    const { want } = q ? listen(q) : { want: [] };
    return items.filter((item) => {
      if (onlyWash && !item.in_wash) return false;
      if (season && !item.seasons.includes(season)) return false;
      if (!q) return true;
      if (want.some((w) => matches(w, item))) return true;
      const hay = [plainName(item), item.name, item.subcategory, item.primary_color, item.brand, ...item.colors, ...item.materials]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [items, season, query, onlyWash]);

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

  const [cleaning, setCleaning] = useState(false);
  async function clean() {
    setCleaning(true);
    try {
      await setWash(laundry.map((i) => i.id), false);
      setWashing(false);
      done();
    } catch (err) {
      Alert.alert("Opslaan mislukt", errorMessage(err));
    } finally {
      setCleaning(false);
    }
  }

  // Hangt er nog weinig, dan staat hier wat er mist.
  const tip = loading ? null : nudge(items);
  // Wat je net ophing en nog gestreken wordt, of niet lukte.
  const hanging = useIntake().filter((j) => j.owned && j.state !== "done" && !items.some((i) => i.id === j.item?.id));
  const header = (
    <View style={styles.header}>
      <ScreenHeader title="Kast" sub={items.length ? `${items.length} ${items.length === 1 ? "stuk" : "stukken"}${laundry.length ? `, ${laundry.length} in de was` : ""}` : undefined} right={<ProfileButton />} />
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
      {(laundry.length > 0 || pickSeason) && (
        <ChipRow>
          {laundry.length > 0 && <Chip icon="wash" label="In de was" selected={onlyWash} onPress={() => setWashing(!onlyWash)} />}
          {pickSeason && SEASONS.map((s) => <Chip key={s} label={SEASON_LABELS[s]} selected={season === s} onPress={() => setSeason(season === s ? null : s)} />)}
        </ChipRow>
      )}
      {onlyWash && <Button label={laundry.length === 1 ? "Weer schoon" : "Alles weer schoon"} icon="check" onPress={clean} loading={cleaning} />}
      {hanging.length > 0 && (
        <View style={styles.hanging}>
          {hanging.map((job) => (
            <JobTile key={job.id} job={job} width={(width - PAGE * 2 - space.lg * 2) / 3} />
          ))}
        </View>
      )}
      {tip && items.length > 0 && !query && !season && !onlyWash && <NudgeCard nudge={tip} style={{ marginTop: space.xs }} />}
    </View>
  );

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <FlatList
        data={lines}
        keyExtractor={(line) => line.key}
        contentContainerStyle={{ paddingBottom: tabSpace }}
        keyboardShouldPersistTaps="handled"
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
              icon="closet"
              title={tip!.title}
              text={tip!.text}
              action={<Button label={tip!.label} icon="search" onPress={() => openQuick()} />}
            />
          ) : (
            <EmptyState icon="noResults" title="Niets gevonden" text="Pas je filters of zoekterm aan." />
          )
        }
      />
    </SafeAreaView>
  );
}

function ItemCard({ item, width }: { item: ClothingItem; width: number }) {
  const height = Math.round(width * 1.24);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${plainName(item)}${item.in_wash ? ", in de was" : ""}`}
      onPress={() => router.push({ pathname: "/item/[id]", params: { id: item.id } })}
      style={({ pressed }) => [{ width, gap: 6 }, pressed && { transform: [{ scale: 0.97 }] }]}
    >
      {item.cutout_path ? (
        <View style={[styles.tile, { width, height }]}>
          <Cutout item={item} width={width - 20} height={height - 20} style={item.in_wash && { opacity: 0.35 }} />
        </View>
      ) : (
        <ItemImage path={item.image_path} style={{ width, height, borderRadius: radius.card }} />
      )}
      {item.in_wash && (
        <View style={styles.wash}>
          <Icon name="wash" size={16} color={colors.ink} weight="regular" />
        </View>
      )}
      {item.ai_status !== "done" && (
        <View style={styles.badge}>
          <StatusBadge status={item.ai_status} onImage />
        </View>
      )}
      <Text style={styles.name} numberOfLines={1}>
        {item.category || item.name ? plainName(item) : "Nieuw stuk"}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: { gap: space.md, paddingHorizontal: PAGE },
  hanging: { flexDirection: "row", flexWrap: "wrap", columnGap: space.lg, rowGap: space.md, overflow: "hidden", marginTop: space.sm },
  search: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 50, paddingHorizontal: space.lg, borderRadius: radius.card, backgroundColor: colors.surface },
  searchInput: { flex: 1, minWidth: 0, fontFamily: fonts.body, fontSize: 16, color: colors.ink, paddingVertical: 10 },
  group: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", marginHorizontal: PAGE, marginTop: space.xl, marginBottom: space.md, paddingTop: space.md, borderTopWidth: 1, borderColor: colors.ink },
  row: { flexDirection: "row", gap: space.sm, paddingHorizontal: PAGE, marginBottom: space.lg },
  tile: { borderRadius: radius.card, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
  name: { fontFamily: fonts.bodyMedium, fontSize: 13, lineHeight: 18, color: colors.ink },
  badge: { position: "absolute", top: 6, left: 6 },
  wash: { position: "absolute", top: 8, right: 8, width: 28, height: 28, borderRadius: 14, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center" },
});
