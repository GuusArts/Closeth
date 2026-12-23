import { router, useFocusEffect } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "@/components/Button";
import { Icon } from "@/components/Icon";
import { Rail } from "@/components/Rail";
import { fitWord, ScoreTag } from "@/components/ScoreTag";
import { Thread, type Point } from "@/components/Thread";
import { errorMessage, prepareItems } from "@/lib/api";
import { useUserId } from "@/lib/auth";
import { useItems } from "@/lib/data";
import { useTabBarSpace } from "@/lib/layout";
import { saveOutfit } from "@/lib/outfits";
import { colors, PAGE, space, type } from "@/lib/theme";
import type { ClothingItem } from "@/lib/types";
import { useFit } from "@/lib/useFit";

type Slot = "coat" | "layer" | "top" | "bottom" | "shoes" | "acc1" | "acc2" | "acc3";
type Extra = Exclude<Slot, "top" | "bottom" | "shoes">;
/** Van buiten naar binnen en van boven naar beneden; zo hangen de rails ook. */
const ORDER: Slot[] = ["coat", "layer", "top", "bottom", "shoes", "acc1", "acc2", "acc3"];
const EXTRA_LABEL: Record<Extra, string> = { coat: "jas", layer: "tweede laag", acc1: "accessoire", acc2: "accessoire", acc3: "accessoire" };
const HEADER = 108;
const ACTIONS = 122;

/** De rail: je kast en je outfit in een. Elke rail schuift los van de andere. */
export default function RailScreen() {
  const userId = useUserId();
  const { data: items, loading, reload } = useItems();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const tabSpace = useTabBarSpace();
  const [at, setAt] = useState<Partial<Record<Slot, number>>>({});
  const [extras, setExtras] = useState<Extra[]>([]);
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
    const acc = of("accessory");
    return { coat: of("outerwear"), layer: of("top"), top: of("top", "dress"), bottom: of("bottom"), shoes: of("shoes"), acc1: acc, acc2: acc, acc3: acc };
  }, [items]);
  const indexOf = (slot: Slot) => {
    // Een tweede laag of accessoire begint bij een ander stuk dan het eerste.
    const start = slot === "layer" || slot === "acc2" ? 1 : slot === "acc3" ? 2 : 0;
    return Math.max(0, Math.min(at[slot] ?? start, rails[slot].length - 1));
  };
  const pick = (slot: Slot) => rails[slot][indexOf(slot)] as ClothingItem | undefined;

  const dress = pick("top")?.category === "dress";
  const shown = ORDER.filter((slot) => ["top", "bottom", "shoes"].includes(slot) || extras.includes(slot as Extra));
  const picked = shown.flatMap((slot) => {
    const item = slot === "bottom" && dress ? undefined : pick(slot);
    return item ? [{ slot, item }] : [];
  });
  // Hetzelfde stuk op twee rails telt een keer.
  const chosen = picked.map((p) => p.item).filter((item, i, all) => all.findIndex((x) => x.id === item.id) === i);
  const complete = Boolean(pick("top") && (dress || pick("bottom")));
  const { feedback, loading: rating } = useFit(chosen.map((i) => i.id));

  // Drie rails vullen precies het scherm; extra rails komen erbij en dan schuift het scherm.
  const room = Math.max(400, height - insets.top - HEADER - ACTIONS - tabSpace);
  const size = (slot: Slot) => room * (slot === "shoes" ? 0.18 : slot === "bottom" ? 0.42 : slot.startsWith("acc") ? 0.24 : 0.4);
  const y: Partial<Record<Slot, number>> = {};
  let total = 0;
  for (const slot of shown) {
    y[slot] = total;
    total += size(slot);
  }
  const points: Point[] = picked.map(({ slot }, i) => ({
    x: width / 2 + 22 + (i % 2) * 8,
    y: y[slot]! + size(slot) * (slot === "shoes" || slot.startsWith("acc") ? 0.62 : 0.52),
  }));

  // Elk stuk draad is zo strak als die twee stukken bij elkaar passen.
  const tension = picked.slice(1).map(({ item }, i) => {
    const before = picked[i].item.id;
    return feedback?.pairs.find((p) => (p.a_id === before && p.b_id === item.id) || (p.b_id === before && p.a_id === item.id))?.score ?? 50;
  });

  // Vaste functies per rail, zodat een rail niet opnieuw opgebouwd wordt als een andere schuift.
  const moves = useMemo(
    () => Object.fromEntries(ORDER.map((slot) => [slot, (index: number) => setAt((v) => ({ ...v, [slot]: index }))])) as Record<Slot, (i: number) => void>,
    [],
  );
  const open = (item: ClothingItem) => router.push({ pathname: "/item/[id]", params: { id: item.id } });

  // Wat er nog bij kan: alleen als er ook echt zoiets in de kast hangt.
  const accessories = extras.filter((e) => e.startsWith("acc")).length;
  const options: { slot: Extra; label: string }[] = [
    ...(rails.coat.length > 0 && !extras.includes("coat") ? [{ slot: "coat" as const, label: "jas" }] : []),
    ...(rails.layer.length > (dress ? 0 : 1) && !extras.includes("layer") ? [{ slot: "layer" as const, label: "tweede laag" }] : []),
    ...(accessories < Math.min(3, rails.acc1.length)
      ? [{ slot: (["acc1", "acc2", "acc3"] as const).find((a) => !extras.includes(a))!, label: "accessoire" }]
      : []),
  ];

  function surprise() {
    const other = (n: number, now: number) => (n < 2 ? 0 : (now + 1 + Math.floor(Math.random() * (n - 1))) % n);
    setAt(Object.fromEntries(shown.map((slot) => [slot, other(rails[slot].length, indexOf(slot))])));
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
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={[type.title, { color: colors.onInk }]} accessibilityRole="header">
            {empty ? "Je kast hangt\nnog leeg" : "Schuif je\noutfit bij elkaar"}
          </Text>
        </View>
        {!empty && (
          <Pressable accessibilityRole="button" accessibilityLabel="Kledingstuk ophangen" onPress={() => router.push("/add-item")} style={styles.add}>
            <Icon name="add" size={26} color={colors.onInk} weight="regular" />
          </Pressable>
        )}
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: tabSpace }}>
        {loading && items.length === 0 ? (
          <View style={{ height: room, justifyContent: "center" }}>
            <ActivityIndicator color={colors.onInk} />
          </View>
        ) : (
          <View style={{ height: total }}>
            {shown.map((slot) =>
              slot === "bottom" && dress ? (
                <View key={slot} style={{ height: size(slot) }}>
                  <View style={styles.rod} />
                  <Text style={[type.eyebrow, styles.note]}>een jurk doet het alleen</Text>
                </View>
              ) : (
                <View key={slot}>
                  <Rail
                    items={rails[slot]}
                    index={indexOf(slot)}
                    onIndex={moves[slot]}
                    onOpen={open}
                    width={width}
                    height={size(slot)}
                    kind={slot === "bottom" ? "clips" : slot === "shoes" || slot.startsWith("acc") ? "shelf" : "shoulders"}
                    emptyText={empty ? "" : slot === "top" ? "nog geen bovenstukken" : slot === "bottom" ? "nog geen broeken of rokken" : "nog geen schoenen"}
                  />
                  {extras.includes(slot as Extra) && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Haal ${EXTRA_LABEL[slot as Extra]} weg`}
                      onPress={() => setExtras(extras.filter((e) => e !== slot))}
                      hitSlop={8}
                      style={styles.remove}
                    >
                      <Icon name="close" size={16} color={colors.onInk} weight="bold" />
                    </Pressable>
                  )}
                </View>
              ),
            )}

            {feedback && <Thread points={points} scores={tension} width={width} height={total} />}

            {chosen.length >= 2 && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={feedback ? feedback.text : "Score wordt berekend"}
                onPress={() => feedback && Alert.alert(feedback.verdict, feedback.text)}
                style={[styles.tag, { top: y.bottom! - 62 }]}
              >
                <ScoreTag score={feedback?.score} word={feedback ? fitWord(feedback.score) : rating ? "even passen" : "geen foto"} />
              </Pressable>
            )}

            {empty && (
              <View style={[styles.emptyBox, { top: size("top") * 0.52 }]}>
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
              <Button
                label="Bekijk in 3D"
                variant="secondary"
                onPress={() => router.push({ pathname: "/rondom", params: { ids: chosen.map((i) => i.id).join(",") } })}
                disabled={!chosen.some((i) => i.cutout_path)}
                style={{ flex: 1.2 }}
              />
            </View>
            <View style={styles.links}>
              {options.length > 0 && !adding && <TextLink label="+ laag" onPress={() => setAdding(true)} />}
              {!adding && complete && <TextLink label={saving ? "bewaren…" : "bewaar outfit"} onPress={() => !saving && save()} />}
              {adding &&
                options.map((o) => (
                  <TextLink
                    key={o.slot}
                    label={`+ ${o.label}`}
                    onPress={() => {
                      setExtras([...extras, o.slot]);
                      setAdding(false);
                    }}
                  />
                ))}
              {!adding && <TextLink label={items.length === 1 ? "je enige stuk" : `alle ${items.length} stukken`} onPress={() => router.push("/wardrobe")} />}
              {!adding && unlabeled > 0 && <TextLink label={`${unlabeled} zonder label`} onPress={() => router.push("/wardrobe")} />}
            </View>
            {cutting > 0 && <Text style={[type.eyebrow, styles.cutting]}>nog {cutting} aan het uitknippen en strijken…</Text>}
          </>
        )}
      </ScrollView>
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
  header: { height: HEADER, flexDirection: "row", alignItems: "flex-start", gap: space.md, paddingHorizontal: PAGE, paddingTop: space.md },
  add: { width: 52, height: 52, borderRadius: 16, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center" },
  rod: { height: 5, backgroundColor: colors.wood },
  note: { marginTop: 64, textAlign: "center", color: colors.onPrimaryMuted },
  tag: { position: "absolute", right: 12 },
  remove: {
    position: "absolute",
    left: 14,
    top: 18,
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: colors.primaryDeep,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyBox: {
    position: "absolute",
    left: PAGE,
    right: PAGE,
    padding: space.xl,
    gap: space.md,
    backgroundColor: colors.bg,
    transform: [{ rotate: "-1.2deg" }],
  },
  actions: { flexDirection: "row", gap: space.md, paddingHorizontal: PAGE, paddingTop: space.lg },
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
  cutting: { textAlign: "center", color: colors.onPrimaryMuted, paddingTop: space.md },
});
