import { router, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Cutout } from "@/components/Cutout";
import { FlatLook } from "@/components/FlatLook";
import { Icon, type IconName } from "@/components/Icon";
import { IconButton } from "@/components/IconButton";
import { Stage3D } from "@/components/Stage3D";
import { usePieces, type StageMessage } from "@/components/stage3d";
import { Alert } from "@/lib/alert";
import { errorMessage } from "@/lib/api";
import { useUserId } from "@/lib/auth";
import { useItems, useShopItems } from "@/lib/data";
import { click } from "@/lib/feel";
import { saveOutfit } from "@/lib/outfits";
import { hangOnRack } from "@/lib/rack-request";
import { openQuick } from "@/lib/quick";
import { plainName } from "@/lib/names";
import { colors, fonts, PAGE, radius, space, type } from "@/lib/theme";
import type { ClothingItem } from "@/lib/types";
import { useFit } from "@/lib/useFit";

type Slot = "extra" | "coat" | "layer" | "top" | "bottom" | "shoes";
type Worn = Record<Slot, string[]>;

/** Links wat eroverheen gaat, rechts wat eronder zit; steeds van boven naar beneden, zoals je het ook aanhebt. */
const SLOTS: { slot: Slot; label: string; icon: IconName; from: string[] }[] = [
  { slot: "extra", label: "Accessoires", icon: "accessory", from: ["accessory"] },
  { slot: "coat", label: "Jas", icon: "outerwear", from: ["outerwear"] },
  { slot: "layer", label: "Laag erover", icon: "stack", from: ["top"] },
  { slot: "top", label: "Boven", icon: "top", from: ["top", "dress"] },
  { slot: "bottom", label: "Onder", icon: "bottom", from: ["bottom"] },
  { slot: "shoes", label: "Schoenen", icon: "shoes", from: ["shoes"] },
];
const OVER = /vest|trui|hoodie|overhemd|sweater/i;
const STRIP = 172;
/** Breedte van een rij knoppen naast het maatje. */
const EDGE = 54;

/** Verdeelt losse stukken over het lichaam. Bij twee bovenstukken gaat de trui of het vest eroverheen. */
function dressUp(items: ClothingItem[]): Worn {
  const of = (c: string) => items.filter((i) => i.category === c).map((i) => i.id);
  const tops = items.filter((i) => i.category === "top").sort((a, b) => Number(OVER.test(a.subcategory ?? "")) - Number(OVER.test(b.subcategory ?? "")));
  const under = [...of("dress"), ...tops.map((i) => i.id)];
  return { extra: of("accessory").slice(0, 3), coat: of("outerwear").slice(0, 1), layer: under.slice(1, 2), top: under.slice(0, 1), bottom: of("bottom").slice(0, 1), shoes: of("shoes").slice(0, 1) };
}

/** Je outfit in 3D, gedragen door het gebreide maatje. Draai hem met je vinger, of tik naast hem op een plek om daar iets anders aan te doen. */
export default function Around() {
  const { ids, from, loved } = useLocalSearchParams<{ ids?: string; /** Vanaf het rek: wat je hier wisselt hangt daar straks ook. */ from?: string; loved?: string }>();
  const userId = useUserId();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { data: owned, loading } = useItems();
  const { data: shop } = useShopItems();
  const [chosen, setChosen] = useState<Worn | null>(null);
  const [slot, setSlot] = useState<Slot>("top");
  const [state, setState] = useState<StageMessage>({ type: "busy", step: "photo" });
  const [saving, setSaving] = useState(false);
  const [sewn, setSewn] = useState(false);

  // Een stuk uit de winkel doet alleen mee als je het al aan het proeven was.
  const items = useMemo(() => [...owned, ...shop.filter((i) => ids?.split(",").includes(i.id))].filter((i) => i.cutout_path), [owned, shop, ids]);
  const start = useMemo(() => {
    const wanted = ids ? ids.split(",") : [];
    const mine = items.filter((i) => wanted.includes(i.id));
    if (mine.length) return dressUp(mine);
    const first = (c: string) => items.filter((i) => i.category === c).slice(0, 1);
    return dressUp([...first("top"), ...first("bottom"), ...first("shoes")]);
  }, [ids, items]);
  const worn = chosen ?? start;
  const find = (id: string) => items.find((i) => i.id === id);
  const outfit = SLOTS.flatMap((s) => worn[s.slot].map(find)).filter((i): i is ClothingItem => Boolean(i));
  const pieces = usePieces(outfit, worn.layer[0]);
  const { feedback } = useFit(outfit.map((i) => i.id));

  const active = SLOTS.find((s) => s.slot === slot)!;
  const options = items.filter((i) => i.category && active.from.includes(i.category) && !(slot === "layer" && worn.top.includes(i.id)) && !(slot === "top" && worn.layer.includes(i.id)));
  const busy = outfit.length > 0 && state.type !== "done" && state.type !== "tap" && state.type !== "fail";
  const sewing = state.type === "busy" && state.id ? find(state.id) : undefined;

  function toggle(item: ClothingItem) {
    click();
    const now = worn[slot];
    const on = now.includes(item.id);
    const next = on ? now.filter((x) => x !== item.id) : slot === "extra" ? [...now.slice(-2), item.id] : [item.id];
    // Een jurk doet het alleen; een broek erbij haalt de jurk weer uit.
    const clear: Partial<Worn> = !on && item.category === "dress" ? { bottom: [] } : {};
    if (!on && slot === "bottom" && find(worn.top[0])?.category === "dress") clear.top = [];
    setState({ type: "busy", step: "photo" });
    setChosen({ ...worn, ...clear, [slot]: next });
  }

  function onMessage(message: StageMessage) {
    if (message.type === "tap") {
      const id = pieces.find((p) => p.key === message.key)?.id;
      const hit = id && SLOTS.find((s) => worn[s.slot].includes(id));
      if (hit) setSlot(hit.slot);
      return;
    }
    if (message.type === "done" && message.pieces.length) setSewn(true);
    setState(message);
  }

  function back() {
    if (chosen && from === "rek" && outfit.length) hangOnRack(outfit);
    else router.back();
  }

  async function save() {
    setSaving(true);
    try {
      const id = await saveOutfit(userId, outfit);
      router.replace({ pathname: "/outfit/[id]", params: { id } });
    } catch (err) {
      Alert.alert("Bewaren mislukt", errorMessage(err));
      setSaving(false);
    }
  }

  return (
    <View style={styles.root}>
      <StatusBar style="dark" />
      {!sewn && (
        <View style={[styles.stage, styles.flat, { top: insets.top + 56, bottom: STRIP + insets.bottom, width }]}>
          <FlatLook items={outfit} width={width - (EDGE + space.md * 2) * 2} height={(height - insets.top - insets.bottom - 56 - STRIP) * 0.97} />
        </View>
      )}
      {outfit.length > 0 && (
        <Stage3D pieces={pieces} open mate score={feedback?.score} loved={loved === "1" && !chosen} onMessage={onMessage} style={[styles.stage, { top: insets.top + 52, bottom: STRIP + insets.bottom, width }]} />
      )}

      <View style={[styles.bar, { top: insets.top + space.sm }]}>
        <View style={styles.end}>
          <IconButton variant="white" icon="back" accessibilityLabel="Terug" onPress={back} />
        </View>
        {feedback && !busy && (
          <Pressable accessibilityRole="button" accessibilityLabel={feedback.text} onPress={() => Alert.alert(feedback.verdict, feedback.text)} style={styles.score}>
            <Text style={styles.scoreNumber}>{feedback.score}</Text>
            <Text style={styles.scoreWord} numberOfLines={1}>
              {feedback.verdict}
            </Text>
          </Pressable>
        )}
        {busy && (
          <View style={styles.score}>
            <ActivityIndicator size="small" color={colors.ink} />
            <Text style={styles.scoreWord} numberOfLines={1}>
              {sewing ? `naait ${(sewing.subcategory ?? sewing.name ?? "stuk").toLowerCase()}` : "legt alles klaar"}
            </Text>
          </View>
        )}
        {/* Een outfit die al bewaard is hoef je pas te bewaren als je iets wisselt. */}
        <View style={[styles.end, { alignItems: "flex-end" }]}>
          {(from === "rek" || chosen) && (
            <Pressable accessibilityRole="button" accessibilityLabel="Bewaar deze outfit" disabled={saving || outfit.length < 2} onPress={save} style={[styles.save, outfit.length < 2 && { opacity: 0.35 }]}>
              {saving ? <ActivityIndicator size="small" color={colors.onInk} /> : <Text style={styles.saveText}>Bewaar</Text>}
            </Pressable>
          )}
        </View>
      </View>

      {state.type === "fail" && (
        <Text style={[type.small, styles.fail]}>3D lukt nu niet. Je outfit kun je gewoon bewaren.</Text>
      )}
      {!loading && items.length === 0 && (
        <Text style={[type.body, styles.fail]}>Hang eerst kleding op. Zodra een stuk is uitgeknipt, kun je het hier van alle kanten bekijken.</Text>
      )}

      {/* Elke plek op het lichaam heeft een vaste knop; wat je aanhebt zie je erin. */}
      {[SLOTS.slice(0, 3), SLOTS.slice(3)].map((part, side) => (
        <View key={side} style={[styles.body, side ? { right: PAGE } : { left: PAGE }, { top: insets.top + 74, bottom: STRIP + insets.bottom + space.sm }]} pointerEvents="box-none">
          {part.map((s) => {
            const has = worn[s.slot].map(find).filter((i): i is ClothingItem => Boolean(i));
            const on = s.slot === slot;
            return (
              <Pressable
                key={s.slot}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                accessibilityLabel={has.length ? `${s.label}: ${has.map((i) => i.name).join(", ")}` : `${s.label}: niets aan`}
                onPress={() => {
                  click();
                  setSlot(s.slot);
                }}
                style={[styles.spot, has.length ? styles.spotFull : styles.spotEmpty, on && styles.spotOn, on && !has.length && styles.spotOnEmpty]}
              >
                {has.length ? <Cutout item={has[has.length - 1]} width={40} height={42} /> : <Icon name={s.icon} size={20} color={on ? colors.onInk : colors.ink} weight="regular" />}
                {has.length > 1 && <Text style={styles.count}>{has.length}</Text>}
              </Pressable>
            );
          })}
        </View>
      ))}

      <View style={[styles.sheet, { height: STRIP + insets.bottom, paddingBottom: insets.bottom }]}>
        <View style={styles.sheetHead}>
          <Text style={type.h3}>{active.label}</Text>
          <Text style={type.small}>{options.length === 0 ? "" : worn[slot].length ? "tik nog eens om uit te doen" : "tik om aan te doen"}</Text>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
          {options.map((item) => {
            const on = worn[slot].includes(item.id);
            return (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`${plainName(item)}${on ? ", aan" : ""}`}
                onPress={() => toggle(item)}
                style={({ pressed }) => [styles.option, on && styles.optionOn, pressed && { opacity: 0.7 }]}
              >
                <Cutout item={item} width={76} height={88} />
              </Pressable>
            );
          })}
          {options.length === 0 && !loading && (
            <Pressable accessibilityRole="button" onPress={() => openQuick()} style={styles.none}>
              <Icon name="add" size={18} color={colors.ink} weight="bold" />
              <Text style={[type.bodyMedium, { color: colors.ink }]}>Hang iets op voor deze plek</Text>
            </Pressable>
          )}
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  stage: { position: "absolute", left: 0 },
  flat: { alignItems: "center", justifyContent: "center" },
  bar: { position: "absolute", left: PAGE, right: PAGE, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm },
  // Twee even brede kanten: dan staat de score ertussen precies in het midden.
  end: { width: 86 },
  score: { flexShrink: 1, flexDirection: "row", alignItems: "center", gap: space.sm, height: 44, paddingHorizontal: space.md, borderRadius: radius.card, backgroundColor: colors.bg },
  scoreNumber: { fontFamily: fonts.bodySemi, fontSize: 20, letterSpacing: -0.6, color: colors.thread },
  scoreWord: { ...type.small, flexShrink: 1, color: colors.ink },
  save: { height: 44, minWidth: 86, paddingHorizontal: space.lg, borderRadius: radius.card, alignItems: "center", justifyContent: "center", backgroundColor: colors.ink },
  saveText: { ...type.h3, color: colors.onInk },
  fail: { position: "absolute", top: "34%", left: PAGE + EDGE + space.md, right: PAGE + EDGE + space.md, textAlign: "center", color: colors.inkSoft },
  body: { position: "absolute", justifyContent: "space-evenly" },
  spot: { width: EDGE, height: EDGE, borderRadius: radius.card, alignItems: "center", justifyContent: "center", borderWidth: 2 },
  spotFull: { backgroundColor: colors.bg, borderColor: colors.bg },
  spotEmpty: { borderColor: colors.surfaceAlt, backgroundColor: colors.surfaceAlt },
  spotOn: { borderColor: colors.ink },
  spotOnEmpty: { backgroundColor: colors.ink },
  count: { position: "absolute", right: -4, top: -6, minWidth: 20, height: 20, borderRadius: 10, overflow: "hidden", textAlign: "center", fontFamily: fonts.bodySemi, fontSize: 12, lineHeight: 20, color: colors.onInk, backgroundColor: colors.ink },
  sheet: { position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: colors.bg, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet },
  sheetHead: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", paddingHorizontal: PAGE, paddingTop: space.lg, paddingBottom: space.sm },
  strip: { flexGrow: 1, paddingHorizontal: PAGE - 10, gap: space.sm, alignItems: "center" },
  option: { padding: 8, borderRadius: radius.card, borderWidth: 2, borderColor: "transparent" },
  optionOn: { borderColor: colors.ink, backgroundColor: colors.surface },
  none: { flexDirection: "row", alignItems: "center", gap: space.sm, height: 88, paddingHorizontal: space.sm },
});
