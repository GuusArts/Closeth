import { router, useFocusEffect } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { type ReactNode, useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, { Easing, FadeInUp, useAnimatedStyle, useSharedValue, withRepeat, withSpring, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AddSheet } from "@/components/AddSheet";
import { Button } from "@/components/Button";
import { Chip } from "@/components/Chip";
import { ChipRow } from "@/components/ChipRow";
import { ExtraRow } from "@/components/ExtraRow";
import { FlyToOutfits } from "@/components/FlyToOutfits";
import { Icon } from "@/components/Icon";
import { IconButton } from "@/components/IconButton";
import { RackThread } from "@/components/RackThread";
import { Rail } from "@/components/Rail";
import { fitWord, SCORE_DOT, ScoreDot } from "@/components/ScoreDot";
import { TodaySheet } from "@/components/TodaySheet";
import { Alert } from "@/lib/alert";
import { errorMessage, formatPrice, markOwned, prepareItems, type Wish } from "@/lib/api";
import { useUserId } from "@/lib/auth";
import { useWardrobeChanges } from "@/lib/changes";
import { useItems } from "@/lib/data";
import { click, done } from "@/lib/feel";
import { forgetIdeas, nextIdea } from "@/lib/ideas";
import { basics, nudge } from "@/lib/nudge";
import { saveOutfit } from "@/lib/outfits";
import { openQuick } from "@/lib/quick";
import { EXTRA_ROW, goesWith, GROUPS, hangUp, MAX_PIECES, rackGrid, SPOTS, type Spot } from "@/lib/rack";
import { type RackRequest, takeRackRequest, useRackRequest } from "@/lib/rack-request";
import { colors, PAGE, radius, space, TAB_BAR, type } from "@/lib/theme";
import { OCCASIONS, useToday } from "@/lib/today";
import type { ClothingItem } from "@/lib/types";
import { useFit } from "@/lib/useFit";

const HEADER = 66;
/** Bovenaan steekt de rode draad iets boven de eerste rail uit; die ruimte gaat van de kop af. */
const PEEK = 12;
/** De balk met Verras me, de score en Bewaar. */
const ACTIONS = 74;
const HINT = 26;
/** Zoveel zakt de score onder de rij met extra stukken. */
const DOT_TOP = 7;
/** Deze twee mogen ook wegblijven: hun rail begint met een lege hanger. */
/** Hier zoekt een lege rail naar. */
const WANTED: Record<Spot, string> = { coat: "jas", top: "trui", bottom: "jeans", shoes: "sneakers", acc: "muts" };
const OPTIONAL: Spot[] = ["coat", "acc"];
/** Bij een nieuw voorstel schuiven de rails een voor een, van boven naar beneden. */
const STAGGER = 90;

/**
 * Het rek: je kast en je outfit in een, en de enige plek waar je outfits kiest.
 * Er hangt meteen een voorstel voor vandaag. Schuif zelf, speld vast wat moet blijven, of laat je verrassen.
 */
export default function RailScreen() {
  const userId = useUserId();
  const { data: owned, loading, reload } = useItems();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const today = useToday();
  const request = useRackRequest();
  /** Per rail het stuk dat in het midden hangt; null is de lege hanger. */
  const [on, setOn] = useState<Partial<Record<Spot, string | null>>>({});
  const [pins, setPins] = useState<Spot[]>([]);
  const [extraIds, setExtraIds] = useState<string[]>([]);
  /** Stukken uit de winkel die je aan het rek proeft. */
  const [guests, setGuests] = useState<ClothingItem[]>([]);
  const [sheet, setSheet] = useState<"add" | "today" | null>(null);
  const [thinking, setThinking] = useState(false);
  /** Er is met deze kleren niets anders te maken. */
  const [stuck, setStuck] = useState(false);
  const [saved, setSaved] = useState<{ id: string; key: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [keeping, setKeeping] = useState(false);
  const [flying, setFlying] = useState<ClothingItem[] | null>(null);
  const [cutting, setCutting] = useState(0);
  const greeted = useRef(false);

  const items = useMemo(() => [...guests.filter((g) => !owned.some((i) => i.id === g.id)), ...owned], [guests, owned]);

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
  useWardrobeChanges(forgetIdeas);

  const rails = useMemo(() => {
    const of = (spot: Spot) => {
      const list = items.filter((i) => GROUPS[spot].categories.includes(i.category ?? ""));
      return OPTIONAL.includes(spot) && list.length ? [null, ...list] : list;
    };
    return Object.fromEntries(SPOTS.map((spot) => [spot, of(spot)])) as Record<Spot, (ClothingItem | null)[]>;
  }, [items]);
  const indexOf = (spot: Spot) => {
    const id = on[spot], at = id === undefined ? -1 : rails[spot].findIndex((i) => (i?.id ?? null) === id);
    return at >= 0 ? at : Math.min(OPTIONAL.includes(spot) ? 1 : 0, Math.max(0, rails[spot].length - 1));
  };
  const pick = (spot: Spot) => rails[spot][indexOf(spot)] ?? undefined;

  const dress = pick("top")?.category === "dress";
  const picked = SPOTS.flatMap((spot) => {
    const item = spot === "bottom" && dress ? undefined : pick(spot);
    return item ? [{ spot, item }] : [];
  });
  const hung = picked.map((p) => p.item);
  // Wat al aan het rek hangt, staat niet ook nog bij de extra's.
  const extras = extraIds.flatMap((id) => items.find((i) => i.id === id && !hung.includes(i)) ?? []);
  const chosen = [...hung, ...extras];
  const chosenKey = chosen.map((i) => i.id).sort().join();
  const spare = items.filter((i) => ["accessory", "top", "outerwear"].includes(i.category ?? "") && !hung.includes(i));
  const complete = Boolean(pick("top") && (dress || pick("bottom")));
  const { feedback, previous, loading: rating } = useFit(chosen.map((i) => i.id));
  const fit = feedback ?? previous;
  const keep = saved?.key === chosenKey ? saved.id : undefined;

  /** Het stuk uit de winkel dat je nu past. */
  const guest = chosen.find((i) => i.owned === false);

  const empty = !loading && items.length === 0;
  // Rek, extra's en knoppen vullen samen precies het scherm.
  const rack = Math.max(370, height - insets.top - insets.bottom - TAB_BAR.height - HEADER - EXTRA_ROW - ACTIONS - HINT);
  const bare = empty ? "" : SPOTS.filter((spot) => rails[spot].length === 0).join();
  const grid = useMemo(() => rackGrid(width, empty ? rack - 40 : rack, SPOTS.filter((spot) => bare.split(",").includes(spot))), [width, rack, empty, bare]);
  const full = chosen.length >= MAX_PIECES;

  // De beste aanvulling, zolang die de outfit echt vooruit helpt.
  const best = full ? undefined : fit?.adds?.find((a) => spare.some((i) => i.id === a.id && goesWith(i, chosen)));
  const tipItem = best && fit && best.score > fit.score ? spare.find((i) => i.id === best.id) : undefined;

  // Vaste functies per rail, zodat een rail niet opnieuw opgebouwd wordt als een andere schuift.
  const moves = useMemo(
    () => Object.fromEntries(SPOTS.map((spot) => [spot, (item: ClothingItem | null) => setOn((v) => ({ ...v, [spot]: item?.id ?? null }))])) as Record<Spot, (item: ClothingItem | null) => void>,
    [],
  );
  const open = (item: ClothingItem) =>
    router.push(item.owned === false ? { pathname: "/shop/[id]", params: { id: item.id } } : { pathname: "/item/[id]", params: { id: item.id } });

  const toggle = (item: ClothingItem) => {
    click();
    setExtraIds((v) => (v.includes(item.id) ? v.filter((id) => id !== item.id) : [...v, item.id]));
  };
  const pin = (spot: Spot) => {
    setStuck(false);
    setPins((v) => (v.includes(spot) ? v.filter((s) => s !== spot) : [...v, spot]));
  };

  /** Hangt een hele combinatie op: het eerste stuk van elke groep aan het rek, de rest erbij. */
  const hang = useCallback((list: ClothingItem[]) => {
    const { spots, extras: rest } = hangUp(list);
    setOn(Object.fromEntries(SPOTS.map((spot) => [spot, spots[spot]?.id ?? null])));
    setExtraIds(rest.map((i) => i.id));
  }, []);

  /** Zonder verbinding: gewoon een andere greep uit de kast. */
  function grab(fixed: Spot[]) {
    setOn((v) => ({
      ...v,
      ...Object.fromEntries(
        SPOTS.filter((spot) => !fixed.includes(spot)).flatMap((spot) => {
          const list = rails[spot].filter((i) => i && i.id !== pick(spot)?.id);
          return list.length ? [[spot, list[Math.floor(Math.random() * list.length)]!.id]] : [];
        }),
      ),
    }));
  }

  /** Het volgende goede voorstel voor dit weer en deze gelegenheid, rond wat er vast zit. */
  async function suggest(opts: { wish?: Wish; fixed?: ClothingItem[]; spots?: Spot[] } = {}) {
    const spots = opts.spots ?? pins;
    const fixed = opts.fixed ?? [...spots.flatMap((spot) => pick(spot) ?? []), ...extras];
    setThinking(true);
    try {
      const idea = await nextIdea(opts.wish ?? today.wish, fixed.map((i) => i.id), greeted.current && chosen.map((i) => i.id));
      const pool = [...fixed, ...items];
      setStuck(!idea);
      if (idea) hang(idea.item_ids.flatMap((id) => pool.find((i) => i.id === id) ?? []));
    } catch {
      grab(spots);
    } finally {
      setThinking(false);
    }
  }

  // Bij het openen hangt er meteen iets goeds voor vandaag.
  const fitting = rails.top.some((i) => i?.category === "dress") || (rails.top.length > 0 && rails.bottom.length > 0);
  const greet = useEffectEvent(() => {
    greeted.current = true;
    suggest();
  });
  useEffect(() => {
    if (!greeted.current && !request && today.ready && fitting) greet();
  }, [today.ready, fitting, request]);

  // Een ander scherm wil iets aan het rek zien.
  const answer = useEffectEvent((r: RackRequest) => {
    takeRackRequest();
    greeted.current = true;
    setGuests(r.items.filter((i) => i.owned === false));
    const { spots } = hangUp(r.items);
    const held = r.build ? SPOTS.filter((spot) => spots[spot]) : [];
    setPins(held);
    if (r.build) suggest({ fixed: r.items, spots: held });
    else hang(r.items);
  });
  useEffect(() => {
    if (!request) return;
    // Eerst het rek in beeld, dan pas de rails laten schuiven.
    const timer = setTimeout(() => answer(request), 60);
    return () => clearTimeout(timer);
  }, [request]);

  /** Toch niet: van het rek. In de winkel hangt het nog bij Op proef. */
  function away(item: ClothingItem) {
    click();
    setGuests((v) => v.filter((g) => g.id !== item.id));
    setPins([]);
    setExtraIds((v) => v.filter((id) => id !== item.id));
  }
  async function keepGuest(item: ClothingItem) {
    setKeeping(true);
    try {
      await markOwned(item.id);
      await reload();
      setGuests((v) => v.filter((g) => g.id !== item.id));
      done();
    } catch (err) {
      Alert.alert("Opslaan mislukt", errorMessage(err));
    } finally {
      setKeeping(false);
    }
  }

  async function save() {
    if (keep) return router.push({ pathname: "/outfit/[id]", params: { id: keep } });
    setSaving(true);
    try {
      const id = await saveOutfit(userId, chosen, { occasion: today.occasion === "gewoon" ? undefined : OCCASIONS.find((o) => o.key === today.occasion)?.label });
      setSaved({ id, key: chosenKey });
      setFlying(chosen);
    } catch (err) {
      Alert.alert("Bewaren mislukt", errorMessage(err));
    } finally {
      setSaving(false);
    }
  }
  const landed = useCallback(() => {
    setFlying(null);
    done();
  }, []);

  const tip = loading ? null : nudge(owned);
  const unlabeled = items.filter((i) => !i.category && i.ai_status === "failed").length;
  const verdict = feedback ? fitWord(feedback.score) : rating ? "Even passen" : "Nog geen score";
  const status =
    cutting > 0 ? `nog ${cutting} aan het uitknippen en strijken…` : stuck ? "meer combinaties zijn er nu niet" : pins.length ? `${pins.map((p) => GROUPS[p].label).join(" en ")} vast, de rest wisselt` : undefined;
  // De knoppen staan even ver links en rechts van de score.
  const gap = SCORE_DOT / 2 + space.md;
  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <StatusBar style="dark" />
      <View style={styles.header}>
        {guest ? (
          <Animated.View key={guest.id} entering={FadeInUp.duration(240)} style={{ flex: 1 }}>
            <Pressable accessibilityRole="button" accessibilityLabel={`${guest.name ?? "Kledingstuk"} op proef. Bekijk`} onPress={() => open(guest)} style={({ pressed }) => pressed && { opacity: 0.6 }}>
              <Text style={[type.title, styles.title]} numberOfLines={1} adjustsFontSizeToFit>
                Op proef
              </Text>
              <Text style={type.small} numberOfLines={1}>
                {[formatPrice(guest), guest.shop_source ?? guest.name].filter(Boolean).join(" bij ")}
              </Text>
            </Pressable>
          </Animated.View>
        ) : (
        <Pressable accessibilityRole="button" accessibilityLabel={`${today.title}, ${today.line}. Gelegenheid of weer wijzigen`} disabled={empty} onPress={() => setSheet("today")} style={({ pressed }) => [{ flex: 1 }, pressed && { opacity: 0.6 }]}>
          <View style={styles.titleRow}>
            <Text style={[type.title, styles.title]} numberOfLines={1} adjustsFontSizeToFit>
              {empty ? "Wat is het hier leeg" : today.title}
            </Text>
            {!empty && <Icon name="down" size={18} color={colors.ink} weight="bold" />}
          </View>
          <Text style={type.small} numberOfLines={1}>
            {empty ? "Zullen we je rek vullen?" : today.line}
          </Text>
        </Pressable>
        )}
        {!empty && (
          <View style={{ flexDirection: "row", gap: space.sm }}>
            {chosen.some((i) => i.cutout_path) && <IconButton icon="3D" accessibilityLabel="Bekijk deze outfit in 3D" onPress={() => router.push({ pathname: "/rondom", params: { ids: chosen.map((i) => i.id).join(), from: "rek" } })} />}
            {guest ? (
              <>
                <IconButton icon="close" accessibilityLabel="Van het rek halen" onPress={() => away(guest)} />
                <Pressable accessibilityRole="button" accessibilityState={{ busy: keeping }} disabled={keeping} onPress={() => keepGuest(guest)} style={({ pressed }) => [styles.keep, pressed && { transform: [{ scale: 0.95 }] }]}>
                  {keeping ? <ActivityIndicator size="small" color={colors.onInk} /> : <Text style={[type.h3, { color: colors.onInk }]}>Houden</Text>}
                </Pressable>
              </>
            ) : (
              <IconButton icon="compose" accessibilityLabel={`Alle ${owned.length} stukken bekijken`} onPress={() => router.push("/wardrobe")} />
            )}
          </View>
        )}
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: PEEK, paddingBottom: insets.bottom + TAB_BAR.height }}>
        {loading && items.length === 0 ? (
          <View style={{ height: rack, justifyContent: "center" }}>
            <ActivityIndicator color={colors.ink} />
          </View>
        ) : (
          <View>
            <View style={[styles.lane, { left: grid.x, width: grid.col, height: grid.height }]} />
            {SPOTS.map((spot, i) =>
              spot === "bottom" && dress ? (
                <View key={spot} style={[styles.free, { height: grid.rows.bottom.height }]}>
                  <Text style={[type.small, { width: grid.col - space.md, textAlign: "center" }]}>Bij een jurk hoeft dit niet</Text>
                </View>
              ) : (
                <Rail
                  key={spot}
                  spot={spot}
                  grid={grid}
                  width={width}
                  items={rails[spot]}
                  index={indexOf(spot)}
                  onPick={moves[spot]}
                  onOpen={open}
                  pinned={pins.includes(spot)}
                  onPin={() => pin(spot)}
                  onFill={empty ? undefined : () => openQuick(WANTED[spot])}
                  delay={i * STAGGER}
                />
              ),
            )}
            <View style={styles.floor} />

            {empty ? (
              <View style={styles.begin}>
                <Text style={[type.body, { color: colors.muted }]}>{tip?.text}</Text>
                <Button label="Hang je eerste stuk op" icon="search" onPress={() => openQuick()} />
                <ChipRow>
                  {basics([]).map((b) => (
                    <Chip key={b} label={b} onPress={() => openQuick(b.toLowerCase())} />
                  ))}
                </ChipRow>
              </View>
            ) : (
              <>
                <RackThread grid={grid} width={width} pieces={picked} pinned={pins} pairs={fit?.pairs} score={EXTRA_ROW + DOT_TOP + SCORE_DOT / 2} />
                <ExtraRow
                  grid={grid}
                  items={extras}
                  onPress={() => setSheet("add")}
                  onAdd={() => setSheet("add")}
                  tip={tipItem && best && { item: tipItem, score: best.score, onPress: () => toggle(tipItem) }}
                />
                <View style={styles.actions}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ busy: thinking }}
                    onPress={() => {
                      click();
                      suggest();
                    }}
                    disabled={thinking}
                    style={({ pressed }) => [styles.action, { left: PAGE, width: grid.mid - gap - PAGE }, pressed && { transform: [{ scale: 0.96 }] }]}
                  >
                    <Spin on={thinking}>
                      <Icon name="shuffle" size={18} color={colors.ink} weight="bold" />
                    </Spin>
                    <Text style={type.h3}>Verras me</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={feedback ? `Score ${feedback.score}. ${feedback.text}` : verdict}
                    onPress={() => feedback && Alert.alert(feedback.verdict, feedback.text)}
                    style={{ position: "absolute", left: grid.mid - SCORE_DOT / 2, top: DOT_TOP }}
                  >
                    <ScoreDot score={chosen.length >= 2 ? fit?.score : undefined} />
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={keep ? "Bewaard, bekijk" : "Bewaar outfit"}
                    accessibilityState={{ busy: saving, disabled: !complete }}
                    onPress={save}
                    disabled={saving || !complete}
                    style={({ pressed }) => [styles.action, styles.main, { left: grid.mid + gap, right: PAGE }, !complete && { opacity: 0.35 }, pressed && { transform: [{ scale: 0.96 }] }]}
                  >
                    {saving ? <ActivityIndicator color={colors.onInk} /> : keep && <Icon name="check" size={18} color={colors.onInk} weight="bold" />}
                    {!saving && <Text style={[type.h3, { color: colors.onInk }]}>{keep ? "Bekijk outfit" : "Bewaar"}</Text>}
                  </Pressable>
                </View>
                {unlabeled > 0 && !status ? (
                  <Pressable accessibilityRole="button" onPress={() => router.push("/wardrobe")} hitSlop={12} style={styles.hint}>
                    <Text style={[type.small, { color: colors.ink, textDecorationLine: "underline" }]}>{unlabeled} nog niet herkend</Text>
                  </Pressable>
                ) : tip && !status && !rating ? (
                  <Pressable accessibilityRole="button" onPress={() => openQuick(tip.query)} hitSlop={12} style={styles.hint}>
                    <Text style={[type.small, { color: colors.ink, textDecorationLine: "underline" }]} numberOfLines={1}>
                      {tip.short}
                    </Text>
                  </Pressable>
                ) : (
                  <Text style={[type.small, styles.hint, { textAlign: "center" }]} numberOfLines={1}>
                    {status ?? verdict}
                  </Text>
                )}
              </>
            )}
          </View>
        )}
      </ScrollView>
      {flying && <FlyToOutfits items={flying} from={{ x: width / 2, y: height * 0.42 }} to={{ x: 12 + ((width - 24) / 5) * 1.5, y: height - insets.bottom - 36 }} onDone={landed} />}
      <AddSheet open={sheet === "add"} onClose={() => setSheet(null)} items={spare} worn={hung} extras={extras} onToggle={toggle} feedback={feedback} full={full} />
      <TodaySheet
        open={sheet === "today"}
        onClose={() => setSheet(null)}
        today={today}
        onChoose={(occasion) => {
          today.choose(occasion);
          setSheet(null);
          suggest({ wish: { ...today.wish, occasion: occasion === "gewoon" ? undefined : occasion } });
        }}
      />
    </View>
  );
}

/** Draait zolang er nagedacht wordt. */
function Spin({ on, children }: { on: boolean; children: ReactNode }) {
  const turn = useSharedValue(0);
  useEffect(() => {
    turn.value = on ? withRepeat(withTiming(turn.value + 360, { duration: 800, easing: Easing.linear }), -1) : withSpring(Math.ceil(turn.value / 360) * 360, { damping: 14, mass: 1 });
  }, [on, turn]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value}deg` }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: { height: HEADER - PEEK, flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: PAGE },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  title: { flexShrink: 1, fontSize: 25, lineHeight: 30 },
  lane: { position: "absolute", top: 0, backgroundColor: colors.surface },
  free: { justifyContent: "center", alignItems: "center", borderTopWidth: 1, borderColor: colors.ink },
  floor: { height: 1, backgroundColor: colors.ink },
  begin: { paddingHorizontal: PAGE, paddingVertical: space.lg, gap: space.lg },
  actions: { height: ACTIONS },
  action: { position: "absolute", top: 12, height: 50, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, borderRadius: radius.card, backgroundColor: colors.surface },
  main: { backgroundColor: colors.ink },
  keep: { height: 44, minWidth: 84, paddingHorizontal: space.md, borderRadius: radius.card, backgroundColor: colors.ink, alignItems: "center", justifyContent: "center" },
  hint: { height: HINT, alignSelf: "stretch", alignItems: "center", paddingHorizontal: PAGE },
});
