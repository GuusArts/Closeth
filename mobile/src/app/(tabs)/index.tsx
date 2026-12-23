import { router, useFocusEffect } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AddSheet } from "@/components/AddSheet";
import { Button } from "@/components/Button";
import { ButtonRow } from "@/components/ButtonRow";
import { Icon } from "@/components/Icon";
import { RackThread } from "@/components/RackThread";
import { Rail } from "@/components/Rail";
import { fitWord, ScoreTag } from "@/components/ScoreTag";
import { errorMessage, prepareItems } from "@/lib/api";
import { useUserId } from "@/lib/auth";
import { useItems } from "@/lib/data";
import { useTabBarSpace } from "@/lib/layout";
import { saveOutfit } from "@/lib/outfits";
import { BUTTON_ROW, goesWith, MAX_PIECES, rackFrames, SPOTS, type Spot } from "@/lib/rack";
import { colors, PAGE, space, type } from "@/lib/theme";
import type { ClothingItem } from "@/lib/types";
import { useFit } from "@/lib/useFit";

const HEADER = 84;
const ACTIONS = 74;
/** Deze twee mogen ook wegblijven: hun rek begint met een lege hanger. */
const OPTIONAL: Partial<Record<Spot, string>> = { coat: "geen jas", acc: "zonder" };
const KIND = { coat: "shoulders", top: "shoulders", acc: "hook", bottom: "clips", shoes: "shelf" } as const;
const EMPTY: Record<Spot, string> = { coat: "nog geen jassen", top: "nog geen bovenstukken", acc: "nog geen accessoires", bottom: "nog geen broeken of rokken", shoes: "nog geen schoenen" };

/** Het rek: je kast en je outfit in een. Vijf stukken hangen er altijd, elk schuift los van de andere. De rest naai je als knoop aan de draad. */
export default function RailScreen() {
  const userId = useUserId();
  const { data: items, loading, reload } = useItems();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const tabSpace = useTabBarSpace();
  const [at, setAt] = useState<Partial<Record<Spot, number>>>({});
  const [extraIds, setExtraIds] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [saving, setSaving] = useState(false);
  const [cutting, setCutting] = useState(0);

  // Stukken die nog niet uitgeknipt zijn (bv. van voor deze versie) alsnog klaarmaken.
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      (async () => {
        try {
          for (let round = 0; round < 60 && !cancelled; round++) {
            const { pending, done } = await prepareItems();
            if (done > 0 && !cancelled) await reload();
            if (!cancelled) setCutting(pending);
            if (pending === 0) return;
          }
        } catch {
          // Niet erg: zonder uitknippen hangt de gewone foto aan de rail.
        }
      })();
      return () => {
        cancelled = true;
      };
    }, [reload]),
  );

  const rails = useMemo(() => {
    const of = (...cats: string[]) => items.filter((i) => i.category && cats.includes(i.category));
    const withNone = (list: ClothingItem[]) => (list.length ? [null, ...list] : []);
    return { coat: withNone(of("outerwear")), top: of("top", "dress"), acc: withNone(of("accessory")), bottom: of("bottom"), shoes: of("shoes") } as Record<Spot, (ClothingItem | null)[]>;
  }, [items]);
  const indexOf = (spot: Spot) => Math.max(0, Math.min(at[spot] ?? (OPTIONAL[spot] ? 1 : 0), rails[spot].length - 1));
  const pick = (spot: Spot) => rails[spot][indexOf(spot)] ?? undefined;

  const dress = pick("top")?.category === "dress";
  const picked = SPOTS.flatMap((spot) => {
    const item = spot === "bottom" && dress ? undefined : pick(spot);
    return item ? [{ spot, item }] : [];
  });
  const hung = picked.map((p) => p.item);
  // Wat al aan het rek hangt, zit niet ook nog als knoop aan de draad.
  const extras = extraIds.flatMap((id) => items.find((i) => i.id === id && !hung.includes(i)) ?? []);
  const chosen = [...hung, ...extras];
  const spare = items.filter((i) => ["accessory", "top", "outerwear"].includes(i.category ?? "") && !hung.includes(i));
  const complete = Boolean(pick("top") && (dress || pick("bottom")));
  const { feedback, previous, loading: rating } = useFit(chosen.map((i) => i.id));
  const fit = feedback ?? previous;

  // Het rek en de knopenrij vullen samen precies het scherm.
  const rack = Math.max(384, height - insets.top - HEADER - ACTIONS - BUTTON_ROW - tabSpace);
  const frames = useMemo(() => rackFrames(width, rack), [width, rack]);
  // De titel past altijd op twee regels naast de knoppen.
  const titleSize = Math.min(34, Math.floor((width - PAGE * 2 - 120) / 7.15));
  const full = chosen.length >= MAX_PIECES;

  // De beste aanvulling, zolang die de outfit echt vooruit helpt.
  const best = full ? undefined : fit?.adds?.find((a) => spare.some((i) => i.id === a.id && goesWith(i, chosen)));
  const tipItem = best && fit && best.score > fit.score ? spare.find((i) => i.id === best.id) : undefined;

  // Vaste functies per rail, zodat een rail niet opnieuw opgebouwd wordt als een andere schuift.
  const moves = useMemo(
    () => Object.fromEntries(SPOTS.map((spot) => [spot, (index: number) => setAt((v) => ({ ...v, [spot]: index }))])) as Record<Spot, (i: number) => void>,
    [],
  );
  const open = (item: ClothingItem) => router.push({ pathname: "/item/[id]", params: { id: item.id } });

  const toggle = (item: ClothingItem) => setExtraIds((v) => (v.includes(item.id) ? v.filter((id) => id !== item.id) : [...v, item.id]));

  function surprise() {
    setAt(
      Object.fromEntries(
        SPOTS.map((spot) => {
          // De lege hanger doet niet mee aan een verrassing.
          const first = OPTIONAL[spot] ? 1 : 0, n = rails[spot].length - first, now = indexOf(spot) - first;
          return [spot, n < 2 ? indexOf(spot) : first + ((Math.max(0, now) + 1 + Math.floor(Math.random() * (n - 1))) % n)];
        }),
      ),
    );
  }

  async function save() {
    setSaving(true);
    try {
      const id = await saveOutfit(userId, chosen);
      router.push({ pathname: "/outfit/[id]", params: { id } });
    } catch (err) {
      Alert.alert("Bewaren mislukt", errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  const empty = !loading && items.length === 0;
  const unlabeled = items.filter((i) => !i.category).length;
  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <Text style={[styles.title, { fontSize: titleSize, lineHeight: titleSize }]} numberOfLines={2} accessibilityRole="header">
          {empty ? "Je kast hangt\nnog leeg" : "Schuif je\noutfit bij elkaar"}
        </Text>
        {!empty && (
          <>
            <Pressable accessibilityRole="button" accessibilityLabel={`Alle ${items.length} stukken bekijken`} onPress={() => router.push("/wardrobe")} style={styles.all}>
              <Icon name="compose" size={24} color={colors.onInk} weight="regular" />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Kledingstuk ophangen" onPress={() => router.push("/add-item")} style={styles.add}>
              <Icon name="add" size={26} color={colors.onInk} weight="regular" />
            </Pressable>
          </>
        )}
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: tabSpace }}>
        {loading && items.length === 0 ? (
          <View style={{ height: rack, justifyContent: "center" }}>
            <ActivityIndicator color={colors.onInk} />
          </View>
        ) : (
          <View style={{ height: rack + (empty ? 0 : BUTTON_ROW) }}>
            {SPOTS.map((spot) => {
              const f = frames[spot];
              return (
                <View key={spot} style={{ position: "absolute", left: f.x, top: f.y, width: f.width, height: f.height }}>
                  {spot === "bottom" && dress ? (
                    <>
                      <View style={styles.rod} />
                      <Text style={[type.eyebrow, styles.note]}>een jurk{"\n"}doet het alleen</Text>
                    </>
                  ) : (
                    <Rail
                      items={rails[spot]}
                      index={indexOf(spot)}
                      onIndex={moves[spot]}
                      onOpen={open}
                      width={f.width}
                      height={f.height}
                      kind={KIND[spot]}
                      emptyText={empty ? "" : EMPTY[spot]}
                      noneText={OPTIONAL[spot]}
                    />
                  )}
                </View>
              );
            })}

            {!empty && (
              <View style={{ position: "absolute", left: 0, right: 0, top: rack }}>
                <ButtonRow
                  items={extras}
                  onPress={() => setAdding(true)}
                  onAdd={() => setAdding(true)}
                  tip={tipItem && best && { item: tipItem, score: best.score, onPress: () => toggle(tipItem) }}
                />
              </View>
            )}

            <RackThread frames={frames} pieces={picked} width={width} height={rack} pairs={fit?.pairs} onward={!empty} />

            {chosen.length >= 2 && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={feedback ? feedback.text : "Score wordt berekend"}
                onPress={() => feedback && Alert.alert(feedback.verdict, feedback.text)}
                style={[styles.tag, { left: width / 2 - 43, top: frames.bottom.y - 6 }]}
              >
                <ScoreTag score={feedback?.score} word={feedback ? fitWord(feedback.score) : rating ? "even passen" : "geen foto"} />
              </Pressable>
            )}

            {empty && (
              <View style={[styles.emptyBox, { top: frames.top.height * 0.52 }]}>
                <Text style={[type.h2, { textAlign: "center" }]}>Begin met het ophangen van je kleding</Text>
                <Text style={[type.body, { textAlign: "center", color: colors.muted }]}>
                  Maak een foto van een kledingstuk. Closeth knipt het uit, herkent wat het is en hangt het aan de rail.
                </Text>
                <Button label="Hang je eerste stuk op" icon="wardrobe" onPress={() => router.push("/add-item")} size="lg" />
              </View>
            )}
          </View>
        )}

        {!empty && items.length > 0 && (
          <>
            <View style={styles.actions}>
              <Pressable accessibilityRole="button" onPress={surprise} style={({ pressed }) => [styles.dashed, pressed && { opacity: 0.7 }]}>
                <Icon name="shuffle" size={20} color={colors.onInk} weight="regular" />
                <Text style={styles.dashedText}>Verras me</Text>
              </Pressable>
              <Button label="Bewaar outfit" variant="secondary" onPress={save} loading={saving} disabled={!complete} style={{ flex: 1.2 }} />
            </View>
            {(unlabeled > 0 || cutting > 0) && (
              <View style={styles.links}>
                {unlabeled > 0 && <TextLink label={`${unlabeled} zonder label`} onPress={() => router.push("/wardrobe")} />}
                {cutting > 0 && <Text style={[type.eyebrow, styles.cutting]}>nog {cutting} aan het uitknippen en strijken…</Text>}
              </View>
            )}
          </>
        )}
      </ScrollView>
      <AddSheet open={adding} onClose={() => setAdding(false)} items={spare} worn={hung} sewn={extras} onToggle={toggle} feedback={feedback} full={full} />
    </View>
  );
}

function TextLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} hitSlop={12}>
      <Text style={styles.link}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.primary },
  header: { height: HEADER, flexDirection: "row", alignItems: "flex-start", gap: space.sm, paddingHorizontal: PAGE, paddingTop: space.sm },
  title: { ...type.title, flex: 1, color: colors.onInk },
  all: { width: 52, height: 52, borderRadius: 16, backgroundColor: colors.primaryDeep, alignItems: "center", justifyContent: "center" },
  add: { width: 52, height: 52, borderRadius: 16, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center" },
  rod: { height: 5, backgroundColor: colors.wood },
  note: { marginTop: 64, textAlign: "center", color: colors.onPrimaryMuted },
  tag: { position: "absolute" },
  emptyBox: {
    position: "absolute",
    left: PAGE,
    right: PAGE,
    padding: space.xl,
    gap: space.md,
    backgroundColor: colors.bg,
    transform: [{ rotate: "-1.2deg" }],
  },
  actions: { flexDirection: "row", gap: space.md, paddingHorizontal: PAGE, paddingTop: space.sm },
  dashed: {
    flex: 1,
    height: 54,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space.sm,
    borderRadius: 16,
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: colors.onPrimaryMuted,
  },
  dashedText: { ...type.h3, color: colors.onInk },
  links: { flexDirection: "row", justifyContent: "center", gap: space.xl, paddingTop: space.lg },
  link: { ...type.eyebrow, color: colors.onInk, textDecorationLine: "underline" },
  cutting: { color: colors.onPrimaryMuted },
});
