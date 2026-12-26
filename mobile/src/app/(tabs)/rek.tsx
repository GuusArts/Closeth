import { router, useFocusEffect } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { type ReactNode, useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, { Easing, FadeInUp, useAnimatedStyle, useSharedValue, withRepeat, withSpring, withTiming, ZoomIn } from "react-native-reanimated";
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
import { matches, type Order, sayWant } from "@/lib/ask";
import { useUserId } from "@/lib/auth";
import { useWardrobeChanges } from "@/lib/changes";
import { dayOf, layOut, localDay, putBack, setWash, tomorrow, unwear, washable, wear } from "@/lib/daily";
import { useItems } from "@/lib/data";
import { click, done } from "@/lib/feel";
import { forgetIdeas, nextIdea } from "@/lib/ideas";
import { forgetItem } from "@/lib/intake";
import { plainName } from "@/lib/names";
import { basics, nudge } from "@/lib/nudge";
import { saveOutfit } from "@/lib/outfits";
import { openQuick } from "@/lib/quick";
import { EXTRA_ROW, goesWith, GROUPS, hangUp, MAX_PIECES, rackGrid, SPOTS, type Spot } from "@/lib/rack";
import { noteRack, type RackRequest, takeRackRequest, useRackRequest } from "@/lib/rack-request";
import { colors, PAGE, radius, space, TAB_BAR, type } from "@/lib/theme";
import { type Asked, dateOf, type Day, OCCASIONS, useDate, useToday, wishFor } from "@/lib/today";
import type { ClothingItem, Plan } from "@/lib/types";
import { useFit } from "@/lib/useFit";

const HEADER = 66;
/** Bovenaan steekt de rode draad iets boven de eerste rail uit; die ruimte gaat van de kop af. */
const PEEK = 12;
/** De balk met Verras me, de score en wat je aandoet. */
const ACTIONS = 74;
const HINT = 26;
/** Zoveel zakt de score onder de rij met extra stukken. */
const DOT_TOP = 7;
/** Hier zoekt een lege rail naar. */
const WANTED: Record<Spot, string> = { coat: "jas", top: "trui", bottom: "jeans", shoes: "sneakers", acc: "muts" };
/** Deze twee mogen ook wegblijven: hun rail begint met een lege hanger. */
const OPTIONAL: Spot[] = ["coat", "acc"];
/** Bij een nieuw voorstel schuiven de rails een voor een, van boven naar beneden. */
const STAGGER = 90;
const keyOf = (ids: string[]) => [...ids].sort().join();
const lower = (i: ClothingItem) => plainName(i).toLowerCase();

/** Een regel onder het rek: wat er net gebeurde, met eventueel iets om op te tikken. */
interface Note {
  text: string;
  onPress?: () => void;
}

/** Een nieuwe dag begint met een nieuw rek, ook als de app de hele nacht open bleef staan. */
export default function TodayScreen() {
  return <RailScreen key={useDate()} />;
}

/**
 * Het rek: je kast en je outfit in een, en de enige plek waar je outfits kiest.
 * Er hangt wat je vandaag aanhebt of had klaargelegd, en anders meteen een voorstel.
 * Schuif zelf, speld vast wat moet blijven, zeg wat je gaat doen, of laat je verrassen.
 */
function RailScreen() {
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
  const [note, setNote] = useState<Note | null>(null);
  /** Wat je vandaag aanhebt, en wat er voor vandaag en morgen klaarligt. */
  const [days, setDays] = useState<Record<Day, { worn: string[]; plan?: Plan }>>();
  const [settling, setSettling] = useState(false);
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
  const loadDays = useCallback(async () => {
    const [now, next] = await Promise.all([dayOf(localDay()), dayOf(tomorrow())]);
    setDays({ vandaag: now, morgen: next });
  }, []);
  useFocusEffect(
    useCallback(() => {
      loadDays().catch(() => setDays((v) => v ?? { vandaag: { worn: [] }, morgen: { worn: [] } }));
    }, [loadDays]),
  );

  // Wat in de was zit hangt hier niet, tenzij je er zelf om vroeg (een bewaarde outfit bijvoorbeeld).
  const called = items.filter((i) => i.in_wash && (extraIds.includes(i.id) || Object.values(on).includes(i.id))).map((i) => i.id).join();
  const hanging = useMemo(() => items.filter((i) => !i.in_wash || called.split(",").includes(i.id)), [items, called]);
  const rails = useMemo(() => {
    const of = (spot: Spot) => {
      const list = hanging.filter((i) => GROUPS[spot].categories.includes(i.category ?? ""));
      return OPTIONAL.includes(spot) && list.length ? [null, ...list] : list;
    };
    return Object.fromEntries(SPOTS.map((spot) => [spot, of(spot)])) as Record<Spot, (ClothingItem | null)[]>;
  }, [hanging]);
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
  const chosenKey = keyOf(chosen.map((i) => i.id));
  const spare = hanging.filter((i) => ["accessory", "top", "outerwear"].includes(i.category ?? "") && !hung.includes(i));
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

  useEffect(() => {
    if (greeted.current && complete && today.day === "vandaag") noteRack(chosenKey.split(","));
  }, [chosenKey, complete, today.day]);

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
    setNote(null);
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

  const wishOf = (t: { occasion: typeof today.occasion; asked?: Asked; weather?: typeof today.weather }) => wishFor(t.occasion, t.asked, t.weather, owned);

  /** Het volgende goede voorstel voor dit weer en deze gelegenheid, rond wat er vast zit. */
  async function suggest(opts: { wish?: Wish; fixed?: ClothingItem[]; spots?: Spot[]; none?: string } = {}) {
    const spots = opts.spots ?? pins;
    const fixed = opts.fixed ?? [...spots.flatMap((spot) => pick(spot) ?? []), ...extras];
    setThinking(true);
    try {
      const wish = opts.wish ?? wishOf(today), idea = await nextIdea(wish, fixed.map((i) => i.id), greeted.current && chosen.map((i) => i.id));
      const pool = [...fixed, ...items];
      if (!idea) setNote({ text: opts.none ?? "meer combinaties zijn er nu niet" });
      if (idea) {
        const list = idea.item_ids.flatMap((id) => pool.find((i) => i.id === id) ?? []);
        hang(list);
        // Eerlijk zijn als er niets hangt dat echt voor sporten bedoeld is.
        if (/sport/i.test(wish.occasion ?? "") && !list.some((i) => i.formality === "sport"))
          setNote((v) => v ?? { text: "nog geen sportkleding in je kast, zoek iets", onPress: () => openQuick("sportbroek", "rek") });
      }
    } catch {
      grab(spots);
    } finally {
      setThinking(false);
    }
  }

  /** Hangt op wat je die dag draagt of had klaargelegd; false als er niets (meer) van is. */
  function hangDay(day: Day): boolean {
    const { worn = [], plan } = days?.[day] ?? {}, ids = day === "vandaag" && worn.length ? worn : plan?.item_ids ?? [];
    const list = ids.flatMap((id) => owned.find((i) => i.id === id) ?? []);
    if (list.length < 2 || list.length < ids.length) return false;
    hang(list);
    setPins([]);
    setNote(ids === worn ? null : { text: day === "vandaag" ? "dit had je klaargelegd" : "dit ligt klaar voor morgen" });
    return true;
  }

  // Bij het openen hangt er wat je aanhebt of klaarlegde, en anders meteen iets goeds voor vandaag.
  const fitting = rails.top.some((i) => i?.category === "dress") || (rails.top.length > 0 && rails.bottom.length > 0);
  const greet = useEffectEvent(() => {
    greeted.current = true;
    if (!hangDay("vandaag")) suggest();
  });
  const known = days !== undefined;
  useEffect(() => {
    if (!greeted.current && !request && today.ready && fitting && known) greet();
  }, [today.ready, fitting, request, known]);

  // Een ander scherm wil iets aan het rek zien.
  const answer = useEffectEvent((r: RackRequest) => {
    takeRackRequest();
    if (r.ask) return setSheet("today");
    // Wat je op Start kiest is voor die dag, ook als het rek nog op morgen stond.
    const now = r.day && r.day !== today.day ? today.set({ day: r.day }) : today;
    if (r.day && !r.items.length && !r.build) {
      greeted.current = true;
      setNote(null);
      return hangDay(r.day) ? undefined : void suggest({ wish: wishOf(now), spots: [], fixed: [] });
    }
    greeted.current = true;
    setNote(null);
    setGuests(r.items.filter((i) => i.owned === false));
    const { spots } = hangUp(r.items);
    const held = r.build ? SPOTS.filter((spot) => spots[spot]) : [];
    setPins(held);
    if (r.build) suggest({ wish: wishOf(now), fixed: r.items, spots: held });
    else hang(r.items);
  });
  useEffect(() => {
    // Voor een dag moet eerst bekend zijn wat er al klaarligt.
    if (!request || (request.day && !(known && today.ready))) return;
    // Eerst het rek in beeld, dan pas de rails laten schuiven.
    const timer = setTimeout(() => answer(request), 60);
    return () => clearTimeout(timer);
  }, [request, known, today.ready]);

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
      forgetItem(item.id);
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
  /** Dit doe ik aan, of leg klaar voor morgen. Nog een keer tikken maakt het ongedaan. */
  const day = today.day, set = (day === "vandaag" ? days?.vandaag.worn : days?.morgen.plan?.item_ids) ?? [];
  const settled = set.length > 0 && keyOf(set) === chosenKey;
  async function settle() {
    const ids = chosen.map((i) => i.id);
    setSettling(true);
    try {
      if (day === "vandaag") await (settled ? unwear(ids) : wear(ids, keep));
      else await (settled ? putBack(dateOf("morgen")) : layOut(ids, dateOf("morgen"), today.occasion));
      await loadDays();
      setNote(settled ? null : { text: day === "vandaag" ? "genoteerd, fijne dag!" : "ligt klaar, morgen hangt het hier" });
      if (!settled) done();
    } catch (err) {
      Alert.alert("Noteren mislukt", errorMessage(err));
    } finally {
      setSettling(false);
    }
  }

  /** Welk stuk bedoel je? Wat er nu hangt gaat voor, dan wat je het laatst droeg. */
  function which(wants: Order["want"], from: ClothingItem[]): ClothingItem[] {
    return wants.flatMap((w) => {
      const fit = from.filter((i) => matches(w, i)), here = fit.find((i) => chosen.includes(i));
      return here ?? [...fit].sort((a, b) => (b.last_worn ?? "").localeCompare(a.last_worn ?? ""))[0] ?? [];
    });
  }
  async function wash(list: ClothingItem[], inWash: boolean) {
    const names = list.length > 2 ? `${list.length} stukken` : list.map(lower).join(" en "), are = list.length > 1 ? "zitten" : "zit";
    try {
      await setWash(list.map((i) => i.id), inWash);
      await reload();
      setNote({
        text: inWash ? `${names} ${are} in de was, zet terug` : `${names} ${list.length > 1 ? "hangen" : "hangt"} weer in je kast`,
        onPress: inWash ? () => wash(list, false) : undefined,
      });
      done();
    } catch (err) {
      return Alert.alert("Opslaan mislukt", errorMessage(err));
    }
    // Hing het aan het rek, dan komt er iets anders voor in de plaats.
    const gone = list.map((i) => i.id);
    if (inWash && chosen.some((i) => gone.includes(i.id))) {
      const spots = pins.filter((spot) => !gone.includes(pick(spot)?.id ?? ""));
      setPins(spots);
      setExtraIds((v) => v.filter((id) => !gone.includes(id)));
      suggest({ spots, fixed: spots.flatMap((spot) => pick(spot) ?? []), wish: { ...wishOf(today), avoid: [...(wishOf(today).avoid ?? []), ...gone] } });
    }
  }

  /** Doet wat je in je eigen woorden zei. */
  function obey(o: Order) {
    setSheet(null);
    setNote(null);
    if (o.act === "search") return openQuick(o.query, "rek");
    if (o.act === "show") return router.navigate({ pathname: "/closet", params: { q: o.query } });
    if (o.act === "save") return complete ? void save() : setNote({ text: "er hangt nog geen hele outfit om te bewaren" });
    if (o.act === "wear") return complete && !settled ? void settle() : undefined;
    if (o.act === "wash" || o.act === "clean") {
      const inWash = o.act === "wash", from = owned.filter((i) => Boolean(i.in_wash) !== inWash);
      const list = o.want.length ? which(o.want, from) : inWash ? chosen.filter((i) => washable(i) && !i.in_wash) : from;
      if (list.length) return void wash(list, inWash);
      return setNote({ text: o.want.length ? `${o.want.map(sayWant).join(" en ")}: ${inWash ? "die hangt niet in je kast" : "die zat niet in de was"}` : inWash ? "er hangt niets om te wassen" : "er zat niets in de was" });
    }
    // "Niet die jas": alleen die wisselt, de rest blijft hangen.
    const other = o.that ? hung.filter((i) => o.avoid.some((w) => matches(w, i))) : [];
    if (other.length && !o.day && !o.occasion && !o.want.length) {
      const gone = other.map((i) => i.id), rest = chosen.filter((i) => !gone.includes(i.id)), wish = wishOf(today);
      return void suggest({ fixed: rest, spots: pins, wish: { ...wish, avoid: [...(wish.avoid ?? []), ...gone] }, none: `je hebt geen andere ${other.map((i) => i.subcategory ?? "").join(" of ")}` });
    }
    const missing = o.want.filter((w) => !owned.some((i) => matches(w, i))), want = o.want.filter((w) => !missing.includes(w));
    // "Ik wil een zwarte jas", en die heb je niet: dan zoeken we hem bij de winkels.
    if (o.open && missing.length) return openQuick(o.query, "rek");

    // Een nieuwe dag of gelegenheid begint opnieuw; anders komt het bij wat je al vroeg.
    const fresh = Boolean(o.day || o.occasion), old = fresh ? undefined : today.asked, said = o.feel || o.temperature !== undefined || o.wet || want.length || o.avoid.length;
    const asked: Asked | undefined = said
      ? {
          feel: o.feel ?? (o.temperature === undefined ? old?.feel : undefined),
          temperature: o.temperature ?? (o.feel ? undefined : old?.temperature),
          wet: o.wet ?? old?.wet,
          want: want.length ? want : (old?.want ?? []),
          avoid: [...(old?.avoid ?? []).filter((a) => !o.want.some((w) => sayWant(w) === sayWant(a))), ...o.avoid],
        }
      : old;
    const next = today.set({ day: o.day, occasion: o.occasion, asked });
    const held = SPOTS.filter((spot) => {
      const item = pick(spot);
      return item && o.keep.some((w) => matches(w, item));
    });
    setPins(held);
    if (!held.length) setExtraIds([]);
    suggest({ wish: wishOf(next), spots: held, fixed: held.flatMap((spot) => pick(spot) ?? []) });
    const dirty = want.find((w) => owned.filter((i) => matches(w, i)).every((i) => i.in_wash));
    if (missing.length) setNote({ text: `geen ${sayWant(missing[0])} in je kast, zoek er een`, onPress: () => openQuick(sayWant(missing[0]), "rek") });
    else if (dirty) setNote({ text: `je ${sayWant(dirty)} zit nog in de was` });
  }

  const landed = useCallback(() => {
    setFlying(null);
    done();
  }, []);

  const tip = loading ? null : nudge(owned);
  const unlabeled = items.filter((i) => !i.category && i.ai_status === "failed").length;
  const verdict = feedback ? fitWord(feedback.score) : rating ? "Even passen" : "Nog geen score";
  const status = note?.text ?? (cutting > 0 ? `nog ${cutting} aan het uitknippen en strijken…` : pins.length ? `${pins.map((p) => GROUPS[p].label).join(" en ")} vast, de rest wisselt` : undefined);
  const main = guest ? "Houden" : day === "vandaag" ? (settled ? "Aan" : "Dit doe ik aan") : settled ? "Ligt klaar" : "Leg klaar";
  const working = guest ? keeping : settling;
  // De knoppen staan even ver links en rechts van de score.
  const gap = SCORE_DOT / 2 + space.md;
  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <StatusBar style="dark" />
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Terug naar Start" onPress={() => router.navigate("/")} hitSlop={{ top: 14, bottom: 14, left: PAGE, right: 6 }} style={({ pressed }) => [styles.back, pressed && { opacity: 0.5 }]}>
          <Icon name="back" size={22} color={colors.ink} weight="bold" />
        </Pressable>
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
        <Pressable accessibilityRole="button" accessibilityLabel={`${today.title}, ${today.line}. Zeg wat je gaat doen`} disabled={empty} onPress={() => setSheet("today")} style={({ pressed }) => [{ flex: 1 }, pressed && { opacity: 0.6 }]}>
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
            <IconButton icon="keep" weight={keep ? "fill" : "regular"} accessibilityLabel={keep ? "Bewaard, bekijk deze outfit" : "Bewaar deze outfit"} onPress={saving || !complete ? undefined : save} style={!complete && { opacity: 0.35 }} />
            {guest && <IconButton icon="close" accessibilityLabel="Van het rek halen" onPress={() => away(guest)} />}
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
                  onFill={empty ? undefined : () => openQuick(WANTED[spot], "rek")}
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
                      setNote(null);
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
                    accessibilityLabel={!guest && settled ? `${main}. Tik om het ongedaan te maken` : main}
                    accessibilityState={{ busy: working, disabled: !guest && !complete, selected: !guest && settled }}
                    onPress={() => {
                      click();
                      if (guest) keepGuest(guest);
                      else settle();
                    }}
                    disabled={working || (!guest && !complete)}
                    style={({ pressed }) => [styles.action, styles.main, { left: grid.mid + gap, right: PAGE }, !guest && settled && styles.settled, !guest && !complete && { opacity: 0.35 }, pressed && { transform: [{ scale: 0.96 }] }]}
                  >
                    {working ? (
                      <ActivityIndicator color={settled ? colors.ink : colors.onInk} />
                    ) : (
                      !guest &&
                      settled && (
                        <Animated.View entering={ZoomIn.springify().damping(11).stiffness(260).mass(0.7)}>
                          <Icon name="check" size={18} color={colors.threadText} weight="bold" />
                        </Animated.View>
                      )
                    )}
                    {!working && (
                      <Text style={[type.h3, { color: !guest && settled ? colors.ink : colors.onInk }]} numberOfLines={1}>
                        {main}
                      </Text>
                    )}
                  </Pressable>
                </View>
                {note?.onPress ? (
                  <Pressable accessibilityRole="button" onPress={note.onPress} hitSlop={12} style={styles.hint}>
                    <Text style={[type.small, { color: colors.ink, textDecorationLine: "underline" }]} numberOfLines={1}>
                      {note.text.charAt(0).toUpperCase() + note.text.slice(1)}
                    </Text>
                  </Pressable>
                ) : unlabeled > 0 && !status ? (
                  <Pressable accessibilityRole="button" onPress={() => router.navigate("/closet")} hitSlop={12} style={styles.hint}>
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
                    {status ? status.charAt(0).toUpperCase() + status.slice(1) : verdict}
                  </Text>
                )}
              </>
            )}
          </View>
        )}
      </ScrollView>
      {flying && <FlyToOutfits items={flying} from={{ x: width / 2, y: height * 0.42 }} to={{ x: 12 + ((width - 24) / 5) * 3.5, y: height - insets.bottom - 36 }} onDone={landed} />}
      <AddSheet open={sheet === "add"} onClose={() => setSheet(null)} items={spare} worn={hung} extras={extras} onToggle={toggle} feedback={feedback} full={full} />
      <TodaySheet
        open={sheet === "today"}
        onClose={() => setSheet(null)}
        today={today}
        onDay={(next) => {
          const now = today.set({ day: next });
          setNote(null);
          if (!hangDay(next)) suggest({ wish: wishOf(now) });
        }}
        onChoose={(occasion) => {
          const now = today.set({ occasion, asked: today.asked });
          setSheet(null);
          setNote(null);
          suggest({ wish: wishOf(now) });
        }}
        onSay={obey}
        onForget={() => {
          setNote(null);
          suggest({ wish: wishOf(today.set({})) });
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
  back: { width: 22, height: 44, marginLeft: -5, marginRight: -2, justifyContent: "center" },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  title: { flexShrink: 1, fontSize: 25, lineHeight: 30 },
  lane: { position: "absolute", top: 0, backgroundColor: colors.surface },
  free: { justifyContent: "center", alignItems: "center", borderTopWidth: 1, borderColor: colors.ink },
  floor: { height: 1, backgroundColor: colors.ink },
  begin: { paddingHorizontal: PAGE, paddingVertical: space.lg, gap: space.lg },
  actions: { height: ACTIONS },
  action: { position: "absolute", top: 12, height: 50, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, borderRadius: radius.card, backgroundColor: colors.surface },
  main: { backgroundColor: colors.ink },
  settled: { backgroundColor: colors.bg, borderWidth: 1.5, borderColor: colors.ink },
  hint: { height: HINT, alignSelf: "stretch", alignItems: "center", paddingHorizontal: PAGE },
});
