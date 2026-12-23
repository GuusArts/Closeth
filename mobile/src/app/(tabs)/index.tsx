import { router, useFocusEffect } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { type ReactNode, useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withSpring, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AddSheet } from "@/components/AddSheet";
import { Button } from "@/components/Button";
import { ButtonRow } from "@/components/ButtonRow";
import { FlyToStack } from "@/components/FlyToStack";
import { Icon } from "@/components/Icon";
import { RackThread } from "@/components/RackThread";
import { Rail } from "@/components/Rail";
import { fitWord, ScoreTag } from "@/components/ScoreTag";
import { TodaySheet } from "@/components/TodaySheet";
import { errorMessage, prepareItems, type Wish } from "@/lib/api";
import { useUserId } from "@/lib/auth";
import { useWardrobeChanges } from "@/lib/changes";
import { useItems } from "@/lib/data";
import { click, done } from "@/lib/feel";
import { forgetIdeas, nextIdea } from "@/lib/ideas";
import { useTabBarSpace } from "@/lib/layout";
import { saveOutfit } from "@/lib/outfits";
import { BUTTON_ROW, goesWith, hangUp, MAX_PIECES, rackFrames, SPOTS, type Spot } from "@/lib/rack";
import { type RackRequest, takeRackRequest, useRackRequest } from "@/lib/rack-request";
import { colors, PAGE, space, type } from "@/lib/theme";
import { OCCASIONS, useToday } from "@/lib/today";
import type { ClothingItem } from "@/lib/types";
import { useFit } from "@/lib/useFit";

const HEADER = 84;
const ACTIONS = 74;
/** Deze twee mogen ook wegblijven: hun rek begint met een lege hanger. */
const OPTIONAL: Partial<Record<Spot, string>> = { coat: "geen jas", acc: "zonder" };
const KIND = { coat: "shoulders", top: "shoulders", acc: "hook", bottom: "clips", shoes: "shelf" } as const;
const EMPTY: Record<Spot, string> = { coat: "nog geen jassen", top: "nog geen bovenstukken", acc: "nog geen accessoires", bottom: "nog geen broeken of rokken", shoes: "nog geen schoenen" };
/** Bij een nieuw voorstel schuiven de rails een voor een, langs de draad. */
const STAGGER = 110;

/**
 * Het rek: je kast en je outfit in een, en de enige plek waar je outfits kiest.
 * Er hangt meteen een voorstel voor vandaag. Schuif zelf, speld vast wat moet blijven, of laat je verrassen.
 */
export default function RailScreen() {
  const userId = useUserId();
  const { data: owned, loading, reload } = useItems();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const tabSpace = useTabBarSpace();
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
    const of = (...cats: string[]) => items.filter((i) => i.category && cats.includes(i.category));
    const withNone = (list: ClothingItem[]) => (list.length ? [null, ...list] : []);
    return { coat: withNone(of("outerwear")), top: of("top", "dress"), acc: withNone(of("accessory")), bottom: of("bottom"), shoes: of("shoes") } as Record<Spot, (ClothingItem | null)[]>;
  }, [items]);
  const indexOf = (spot: Spot) => {
    const id = on[spot], at = id === undefined ? -1 : rails[spot].findIndex((i) => (i?.id ?? null) === id);
    return at >= 0 ? at : Math.min(OPTIONAL[spot] ? 1 : 0, Math.max(0, rails[spot].length - 1));
  };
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
  const chosenKey = chosen.map((i) => i.id).sort().join();
  const spare = items.filter((i) => ["accessory", "top", "outerwear"].includes(i.category ?? "") && !hung.includes(i));
  const complete = Boolean(pick("top") && (dress || pick("bottom")));
  const { feedback, previous, loading: rating } = useFit(chosen.map((i) => i.id));
  const fit = feedback ?? previous;
  const keep = saved?.key === chosenKey ? saved.id : undefined;

  // Het rek en de knopenrij vullen samen precies het scherm.
  const rack = Math.max(368, height - insets.top - HEADER - ACTIONS - BUTTON_ROW - tabSpace);
  const frames = useMemo(() => rackFrames(width, rack), [width, rack]);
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

  /** Hangt een hele combinatie op: het eerste stuk van elke soort aan het rek, de rest als knoop. */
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

  const empty = !loading && items.length === 0;
  const unlabeled = items.filter((i) => !i.category && i.ai_status === "failed").length;
  const title = empty ? "Je kast hangt\nnog leeg" : today.title;
  // De titel past altijd op twee regels naast de knop.
  const room = width - PAGE * 2 - (empty ? 0 : 52 + 30 + space.md * 2);
  const titleSize = Math.min(34, Math.floor(room / (0.53 * Math.max(...title.split("\n").map((l) => l.length)))));
  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${title.replace("\n", " ")}. Gelegenheid of weer wijzigen`} disabled={empty} onPress={() => setSheet("today")} style={styles.titleBox}>
          <Text style={[styles.title, { fontSize: titleSize, lineHeight: titleSize * 1.04 }]} numberOfLines={2}>
            {title}
          </Text>
          {!empty && (
            <View style={styles.caret}>
              <Icon name="down" size={18} color={colors.onInk} weight="bold" />
            </View>
          )}
        </Pressable>
        {!empty && (
          <Pressable accessibilityRole="button" accessibilityLabel={`Alle ${owned.length} stukken bekijken`} onPress={() => router.push("/wardrobe")} style={styles.all}>
            <Icon name="compose" size={24} color={colors.onInk} weight="regular" />
          </Pressable>
        )}
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: tabSpace }}>
        {loading && items.length === 0 ? (
          <View style={{ height: rack, justifyContent: "center" }}>
            <ActivityIndicator color={colors.onInk} />
          </View>
        ) : (
          <View style={{ height: rack + (empty ? 0 : BUTTON_ROW) }}>
            {SPOTS.map((spot, i) => {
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
                      onPick={moves[spot]}
                      onOpen={open}
                      width={f.width}
                      height={f.height}
                      kind={KIND[spot]}
                      emptyText={empty ? "" : EMPTY[spot]}
                      noneText={OPTIONAL[spot]}
                      pinned={pins.includes(spot)}
                      onPin={() => pin(spot)}
                      pinSide={f.x > 0 ? "right" : "left"}
                      delay={i * STAGGER}
                    />
                  )}
                </View>
              );
            })}

            {!empty && (
              <View style={{ position: "absolute", left: 0, right: 0, top: rack }}>
                <ButtonRow
                  items={extras}
                  onPress={() => setSheet("add")}
                  onAdd={() => setSheet("add")}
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
                <ScoreTag score={fit?.score} word={feedback ? fitWord(feedback.score) : rating ? "even passen" : "geen foto"} />
              </Pressable>
            )}

            {empty && (
              <View style={[styles.emptyBox, { top: frames.top.height * 0.52 }]}>
                <Text style={[type.h2, { textAlign: "center" }]}>Begin met het ophangen van je kleding</Text>
                <Text style={[type.body, { textAlign: "center", color: colors.muted }]}>
                  Maak van elk stuk een foto, of haal het uit een webwinkel. Closeth knipt het uit, herkent wat het is en hangt het op.
                </Text>
                <Button label="Hang je eerste stuk op" icon="wardrobe" onPress={() => router.push("/add-item")} size="lg" />
              </View>
            )}
          </View>
        )}

        {!empty && items.length > 0 && (
          <>
            <View style={styles.actions}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ busy: thinking }}
                onPress={() => {
                  click();
                  suggest();
                }}
                disabled={thinking}
                style={({ pressed }) => [styles.dashed, pressed && { transform: [{ scale: 0.97 }] }]}
              >
                <Spin on={thinking}>
                  <Icon name="shuffle" size={20} color={colors.onInk} weight="regular" />
                </Spin>
                <Text style={styles.dashedText}>Verras me</Text>
              </Pressable>
              <Button label={keep ? "Bewaard, bekijk" : "Bewaar outfit"} icon={keep ? "check" : undefined} variant="secondary" onPress={save} loading={saving} disabled={!complete} style={{ flex: 1.2, paddingHorizontal: space.sm }} />
            </View>
            <View style={styles.links}>
              {cutting > 0 ? (
                <Text style={styles.hint}>nog {cutting} aan het uitknippen en strijken…</Text>
              ) : unlabeled > 0 ? (
                <TextLink label={`${unlabeled} nog niet herkend`} onPress={() => router.push("/wardrobe")} />
              ) : (
                <Text style={styles.hint}>{stuck ? "meer combinaties zijn er nu niet" : pins.length ? `${pins.length} vastgespeld, de rest wisselt` : "speld vast wat moet blijven hangen"}</Text>
              )}
            </View>
          </>
        )}
      </ScrollView>
      {flying && <FlyToStack items={flying} from={{ x: width / 2, y: height * 0.45 }} to={{ x: 12 + ((width - 24) / 5) * 1.5, y: height - insets.bottom - 40 }} onDone={landed} />}
      <AddSheet open={sheet === "add"} onClose={() => setSheet(null)} items={spare} worn={hung} sewn={extras} onToggle={toggle} feedback={feedback} full={full} />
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
    turn.value = on ? withRepeat(withTiming(turn.value + 360, { duration: 800, easing: Easing.linear }), -1) : withSpring(Math.ceil(turn.value / 360) * 360, { damping: 14 });
  }, [on, turn]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value}deg` }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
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
  titleBox: { flex: 1, flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 60 },
  title: { ...type.title, flexShrink: 1, color: colors.onInk },
  caret: { width: 30, height: 30, borderRadius: 10, backgroundColor: colors.primaryDeep, alignItems: "center", justifyContent: "center" },
  all: { width: 52, height: 52, borderRadius: 16, backgroundColor: colors.primaryDeep, alignItems: "center", justifyContent: "center" },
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
  links: { flexDirection: "row", justifyContent: "center", gap: space.xl, paddingTop: space.md },
  link: { ...type.eyebrow, color: colors.onInk, textDecorationLine: "underline" },
  hint: { ...type.eyebrow, color: colors.onPrimaryMuted },
});
