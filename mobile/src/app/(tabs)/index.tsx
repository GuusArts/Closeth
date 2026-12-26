import { router, useFocusEffect } from "expo-router";
import { type ReactNode, useCallback, useEffect, useEffectEvent, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, { FadeIn, FadeInDown, FadeOut, ZoomIn } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button } from "@/components/Button";
import { Cutout } from "@/components/Cutout";
import { Hanger, type HangerKind } from "@/components/Hanger";
import { Icon, type IconName } from "@/components/Icon";
import { MiniLook } from "@/components/MiniLook";
import { ProfileButton } from "@/components/ProfileButton";
import { fitWord, SCORE_DOT, ScoreDot } from "@/components/ScoreDot";
import { ScreenHeader } from "@/components/ScreenHeader";
import { ShortThread } from "@/components/Thread";
import { Alert } from "@/lib/alert";
import { errorMessage, formatPrice } from "@/lib/api";
import { useWardrobeChanges } from "@/lib/changes";
import { dayOf, localDay, tomorrow, unwear, wear } from "@/lib/daily";
import { useItems, useOutfits, useShopItems } from "@/lib/data";
import { click, done } from "@/lib/feel";
import { forgetIdeas, nextIdea } from "@/lib/ideas";
import { useTabBarSpace } from "@/lib/layout";
import { plainName } from "@/lib/names";
import { nudge } from "@/lib/nudge";
import { openQuick } from "@/lib/quick";
import { openRack, takeRack } from "@/lib/rack-request";
import { colors, PAGE, radius, space, type } from "@/lib/theme";
import { useDate, useToday, wishFor } from "@/lib/today";
import type { ClothingItem } from "@/lib/types";
import { useFit } from "@/lib/useFit";

/** De rij met de score: zo zakt hij onder de outfit, net als aan het rek. */
const ACTIONS = 74, DOT_TOP = 7;
/** Zoveel stukken laat de roede zien; de rest hangt in je kast. */
const SHOWN = 12;
const HOOKS: Record<string, HangerKind | undefined> = { top: "shoulders", outerwear: "shoulders", dress: "shoulders", bottom: "clips", accessory: "hook" };

const hello = (hour: number) => (hour < 6 ? "Goedenacht" : hour < 12 ? "Goedemorgen" : hour < 18 ? "Goedemiddag" : "Goedenavond");
/** Een ander scherm openen op een vaste plek; de tijd erbij, zodat het ook de tweede keer werkt. */
const now = () => String(Date.now());

export default function Home() {
  return <Start key={useDate()} />;
}

/** De voordeur: wat je vandaag aandoet, en daaronder alles wat je met je kleren kunt. */
function Start() {
  const { data: items, loading } = useItems();
  const { data: wishes } = useShopItems();
  const { data: outfits } = useOutfits();
  const tabSpace = useTabBarSpace();
  const today = useToday();
  const [days, setDays] = useState<{ worn: string[]; plan: string[]; next: string[] }>();
  const loadDays = useCallback(async () => {
    const [a, b] = await Promise.all([dayOf(localDay()), dayOf(tomorrow())]);
    setDays({ worn: a.worn, plan: a.plan?.item_ids ?? [], next: b.plan?.item_ids ?? [] });
  }, []);
  useFocusEffect(
    useCallback(() => {
      loadDays().catch(() => setDays((v) => v ?? { worn: [], plan: [], next: [] }));
    }, [loadDays]),
  );

  const clean = items.filter((i) => !i.in_wash), has = (c: string) => clean.some((i) => i.category === c);
  const able = has("dress") || (has("top") && has("bottom")), washing = items.length - clean.length;
  const look = useLook(items, able, today, days);
  const ids = look.items.map((i) => i.id).join(), tip = nudge(items);
  const worth = wishes.filter((w) => w.price != null), coin = worth[0]?.currency ?? null;
  const total = worth.length > 1 && worth.length === wishes.length && worth.every((w) => w.currency === coin) ? formatPrice({ price: worth.reduce((n, w) => n + w.price!, 0), currency: coin }) : undefined;
  const scan = (place: "kast" | "shop") => router.push({ pathname: "/scan", params: { place } });

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <ScrollView contentContainerStyle={{ paddingBottom: tabSpace }} showsVerticalScrollIndicator={false}>
        <View style={{ paddingHorizontal: PAGE, paddingBottom: space.lg }}>
          <ScreenHeader title={hello(new Date().getHours())} sub={new Date().toLocaleDateString("nl-NL", { weekday: "long", day: "numeric", month: "long" })} right={<ProfileButton />} />
        </View>

        {loading && !items.length ? (
          <View style={styles.wait}>
            <ActivityIndicator color={colors.ink} />
          </View>
        ) : able ? (
          <Today look={look} today={today} onChanged={loadDays} />
        ) : (
          <View style={styles.begin}>
            <Hanger width={92} />
            <Text style={[type.display, { textAlign: "center" }]}>{items.length ? tip?.title : "Hier hangt straks je outfit"}</Text>
            <Text style={[type.body, styles.beginText]}>{items.length ? tip?.text : "Elke dag kies ik iets uit je eigen kast, passend bij het weer en bij wat je gaat doen. Hang eerst wat kleren op."}</Text>
            <Button label={items.length ? (tip?.label ?? "Hang iets op") : "Hang je eerste stuk op"} icon="add" style={{ alignSelf: "stretch" }} onPress={() => openQuick(items.length ? tip?.query : {})} />
          </View>
        )}

        <Part title="In de winkel" to={wishes.length ? `${wishes.length} op proef` : undefined} onPress={() => router.navigate("/shop")}>
          <View style={styles.pair}>
            <Tile main icon="scan" label="Scan een label" hint="Ik lees merk, code en prijs en zoek het stuk" onPress={() => scan("shop")} />
            <Tile icon="bag" label="Past dit erbij?" hint="Van een foto of link, naast je eigen kleren" onPress={() => openQuick({}, "shop")} />
          </View>
          {wishes.length > 0 && (
            <Pressable accessibilityRole="button" accessibilityLabel={`${wishes.length} op proef. Bekijk wat je moet kopen`} onPress={() => router.navigate("/shop")} style={({ pressed }) => [styles.trials, pressed && { transform: [{ scale: 0.985 }] }]}>
              {wishes.slice(0, 3).map((w) => (
                <View key={w.id} style={styles.trial}>
                  <Cutout item={w} width={42} height={52} />
                </View>
              ))}
              <View style={{ flex: 1, marginLeft: space.xs }}>
                <Text style={type.h3}>Kopen of laten hangen?</Text>
                <Text style={type.small}>{total ? `Samen ${total}` : "Kijk hoe het bij je kast past"}</Text>
              </View>
              <Icon name="forward" size={18} color={colors.muted} weight="bold" />
            </Pressable>
          )}
        </Part>

        <Part title="Je kast" to={items.length ? `${items.length} ${items.length === 1 ? "stuk" : "stukken"}` : undefined} onPress={() => router.navigate("/closet")}>
          {items.length > 0 && <Rod items={items} />}
          <Line icon="add" label="Hang iets op" hint="Via een winkel, een link of een foto" onPress={() => openQuick({}, "kast")} />
          <Line icon="scan" label="Scan wat je al hebt" hint="Het label van iets uit je eigen kast" onPress={() => scan("kast")} />
          {items.length > 0 && <Line icon="search" label="Zoek in je kast" hint="Op kleur, stof, merk of seizoen" onPress={() => router.navigate("/closet")} />}
          {items.length > 0 && <Line icon="wash" label="In de was" hint={washing ? `${washing} ${washing === 1 ? "stuk telt" : "stukken tellen"} even niet mee` : "Alles is schoon"} value={washing || undefined} onPress={() => router.navigate({ pathname: "/closet", params: { was: washing ? "1" : "", t: now() } })} />}
        </Part>

        <Part title="Outfits" to={outfits.length ? `${outfits.length} bewaard` : undefined} onPress={() => router.navigate({ pathname: "/outfits", params: { toon: "bewaard", t: now() } })}>
          {!able && <Text style={[type.body, { color: colors.muted }]}>Zodra er een trui en een broek hangen, maak ik hier outfits voor je.</Text>}
          {able && (
            <>
              <View style={styles.pair}>
                <Tile small icon="shuffle" label="Verras me" hint="Iets waar je zelf niet op kwam" onPress={() => openRack({ build: true, day: "vandaag" })} />
                <Tile small icon="tomorrow" label={days?.next.length ? "Ligt klaar" : "Leg klaar"} hint={days?.next.length ? "Je outfit voor morgen" : "Je outfit voor morgen, bij het weer"} onPress={() => openRack({ day: "morgen" })} />
              </View>
              <View style={styles.pair}>
                <Tile small icon="turn" label="Draai in 3D" hint="Je outfit van alle kanten" onPress={() => ids && router.push({ pathname: "/rondom", params: { ids } })} />
                <Tile small icon="tryon" label="Pas op je foto" hint="Zie hoe het jou staat" onPress={() => router.push("/tryon")} />
              </View>
              <Line icon="keep" label="Bewaarde outfits" hint={outfits.length ? "Je favorieten op een rij" : "Bewaar er een met het vlaggetje op het rek"} value={outfits.length || undefined} onPress={() => router.navigate({ pathname: "/outfits", params: { toon: "bewaard", t: now() } })} />
              <Line icon="log" label="Wat droeg ik?" hint="Je dagen op een rij" onPress={() => router.navigate({ pathname: "/outfits", params: { toon: "gedragen", t: now() } })} />
            </>
          )}
        </Part>
      </ScrollView>
    </SafeAreaView>
  );
}

type Look = ReturnType<typeof useLook>;

/** Wat er vandaag op Start hangt: wat je aanhebt, anders wat je klaarlegde, anders een voorstel. */
function useLook(items: ClothingItem[], able: boolean, today: ReturnType<typeof useToday>, days?: { worn: string[]; plan: string[] }) {
  const [idea, setIdea] = useState<string[]>();
  const [thinking, setThinking] = useState(false);
  const [open, setOpen] = useState(false);
  useFocusEffect(
    useCallback(() => {
      // Koos je net iets aan het rek, dan hangt dat hier ook.
      const chosen = takeRack();
      if (chosen.length) setIdea(chosen);
      setOpen(true);
      return () => setOpen(false);
    }, []),
  );
  useWardrobeChanges(forgetIdeas);
  const find = (ids: string[] = []) => {
    const list = ids.flatMap((id) => items.find((i) => i.id === id) ?? []);
    return list.length >= 2 && list.length === ids.length ? list : [];
  };
  const wearing = find(days?.worn), planned = find(days?.plan), free = find(idea);
  // Vroeg je om iets anders, dan gaat dat voor.
  const list = free.length ? free : wearing.length ? wearing : planned;
  const is = (other: ClothingItem[]) => list.length > 0 && other.length === list.length && other.every((i) => list.includes(i));
  const kind = is(wearing) ? "worn" : is(planned) ? "plan" : "idea";

  const next = async () => {
    setThinking(true);
    try {
      const got = await nextIdea(wishFor(today.occasion, today.asked, today.weather, items), [], list.length ? list.map((i) => i.id) : false);
      if (got) setIdea(got.item_ids);
    } catch {
      // Geen bereik: dan blijft hangen wat er hing.
    } finally {
      setThinking(false);
    }
  };
  const first = useEffectEvent(next);
  const bare = open && able && Boolean(days) && today.ready && !list.length;
  useEffect(() => {
    if (!bare) return;
    const timer = setTimeout(first, 0);
    return () => clearTimeout(timer);
  }, [bare]);
  // Kies je op het rek een andere gelegenheid, dan hoort hier ook iets anders te hangen.
  const [about, setAbout] = useState(today.occasion);
  if (about !== today.occasion) {
    setAbout(today.occasion);
    setIdea(undefined);
  }
  return { items: list, kind, thinking, next, forget: () => setIdea(undefined) };
}

/** Je outfit van vandaag aan een klein rek, met links het weer en rechts wat je gaat doen. */
function Today({ look, today, onChanged }: { look: Look; today: ReturnType<typeof useToday>; onChanged: () => Promise<void> }) {
  const { width, height } = useWindowDimensions();
  const tall = Math.round(Math.min(330, Math.max(236, height * 0.36))), lane = Math.round(width * 0.47), mid = width / 2;
  const ids = look.items.map((i) => i.id), key = ids.join();
  const { feedback, previous } = useFit(ids), score = (feedback ?? previous)?.score;
  const [saving, setSaving] = useState(false);
  const side = { width: mid - lane / 2, paddingTop: Math.round(tall * 0.26) };
  const on = look.kind === "worn", gap = SCORE_DOT / 2 + space.md, weather = today.weather;
  const saying = on ? "Dit heb je aan" : look.kind === "plan" ? "Dit had je klaargelegd" : score === undefined ? "Even kiezen" : `${fitWord(score)}. Tik op de kleren om zelf te kiezen`;

  async function settle() {
    click();
    setSaving(true);
    try {
      await (on ? unwear(ids) : wear(ids));
      await onChanged();
      look.forget();
      if (!on) done();
    } catch (err) {
      Alert.alert("Noteren mislukt", errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <View>
      <View style={{ height: tall }}>
        <View style={[styles.lane, { left: mid - lane / 2, width: lane }]} />
        <View style={styles.rod} />
        <Side style={{ left: 0, ...side }} icon={weather?.wet ? "rain" : "weather"} label={weather ? `${weather.feels}°` : "Het weer"} hint={weather ? (today.sky ?? "") : "Waar woon je?"} say={weather ? `Het voelt als ${weather.feels} graden, ${today.sky}. Tik om te wijzigen` : "Zet je plaats, dan kies ik bij het weer"} onPress={() => openRack({ ask: true })} />
        <Side style={{ right: 0, ...side }} icon={today.occasion === "gewoon" ? "log" : "check"} label={today.occasion === "gewoon" ? "Plannen?" : today.title} hint={today.occasion === "gewoon" ? "Zeg wat je gaat doen" : "Tik om te wijzigen"} say="Zeg wat je gaat doen, dan kies ik daar iets bij" onPress={() => openRack({ ask: true })} />
        <Pressable accessibilityRole="button" accessibilityLabel={ids.length ? `Je outfit: ${look.items.map(plainName).join(", ")}. Open het rek om zelf te kiezen` : "Open het rek"} onPress={() => openRack({ items: look.items, day: "vandaag" })} style={({ pressed }) => [styles.look, { left: mid - lane / 2, width: lane, height: tall }, pressed && { transform: [{ scale: 0.98 }] }]}>
          {look.items.length ? (
            <Animated.View key={key} entering={FadeInDown.springify().damping(15).stiffness(150).mass(0.9)} exiting={FadeOut.duration(120)} style={{ position: "absolute", left: 6, top: 6 }}>
              <MiniLook items={look.items} width={lane - 12} height={tall - 10} />
            </Animated.View>
          ) : (
            <ActivityIndicator color={colors.ink} />
          )}
        </Pressable>
        <ShortThread mid={mid} half={lane / 2} floor={tall - 58} to={tall + DOT_TOP + SCORE_DOT / 2} width={width} score={score ?? 60} />
      </View>
      <View style={{ height: ACTIONS }}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ busy: look.thinking }}
          disabled={look.thinking}
          onPress={() => {
            click();
            look.next();
          }}
          style={({ pressed }) => [styles.action, { left: PAGE, width: mid - gap - PAGE }, pressed && { transform: [{ scale: 0.96 }] }]}
        >
          {look.thinking ? <ActivityIndicator color={colors.ink} /> : <Icon name="shuffle" size={18} color={colors.ink} weight="bold" />}
          <Text style={type.h3}>Iets anders</Text>
        </Pressable>
        <View style={{ position: "absolute", left: mid - SCORE_DOT / 2, top: DOT_TOP }}>
          <ScoreDot score={ids.length ? score : undefined} />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={on ? "Aan. Tik om het ongedaan te maken" : "Dit doe ik aan"}
          accessibilityState={{ busy: saving, selected: on, disabled: !ids.length }}
          disabled={saving || !ids.length}
          onPress={settle}
          style={({ pressed }) => [styles.action, styles.main, { left: mid + gap, right: PAGE }, on && styles.settled, !ids.length && { opacity: 0.35 }, pressed && { transform: [{ scale: 0.96 }] }]}
        >
          {saving ? (
            <ActivityIndicator color={on ? colors.ink : colors.onInk} />
          ) : (
            <>
              {on && (
                <Animated.View entering={ZoomIn.springify().damping(11).stiffness(260).mass(0.7)}>
                  <Icon name="check" size={18} color={colors.threadText} weight="bold" />
                </Animated.View>
              )}
              <Text style={[type.h3, { color: on ? colors.ink : colors.onInk }]}>{on ? "Aan" : "Dit doe ik aan"}</Text>
            </>
          )}
        </Pressable>
      </View>
      <Animated.Text key={saying} entering={FadeIn.duration(220)} style={[type.small, styles.saying]} numberOfLines={1}>
        {saying}
      </Animated.Text>
    </View>
  );
}

/** Een van de twee vakken naast je outfit. */
function Side({ style, icon, label, hint, say, onPress }: { style: object; icon: IconName; label: string; hint: string; say: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={say}
      onPress={() => {
        click();
        onPress();
      }}
      style={({ pressed }) => [styles.side, style, pressed && { opacity: 0.55 }]}
    >
      <Icon name={icon} size={26} color={colors.ink} weight="regular" />
      <Text style={[type.h3, styles.center]} numberOfLines={2}>
        {label}
      </Text>
      <Text style={[type.small, styles.center]} numberOfLines={3}>
        {hint}
      </Text>
    </Pressable>
  );
}

function Part({ title, to, onPress, children }: { title: string; to?: string; onPress: () => void; children: ReactNode }) {
  return (
    <View style={styles.part}>
      <View style={styles.partHead}>
        <Text style={[type.h2, { flex: 1 }]} accessibilityRole="header">
          {title}
        </Text>
        {to && (
          <Pressable accessibilityRole="button" accessibilityLabel={`${title}, ${to}`} onPress={onPress} hitSlop={14} style={({ pressed }) => [styles.to, pressed && { opacity: 0.5 }]}>
            <Text style={type.small}>{to}</Text>
            <Icon name="forward" size={14} color={colors.muted} weight="bold" />
          </Pressable>
        )}
      </View>
      {children}
    </View>
  );
}

function Tile({ icon, label, hint, main, small, onPress }: { icon: IconName; label: string; hint: string; main?: boolean; small?: boolean; onPress: () => void }) {
  const tone = main ? colors.onInk : colors.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}. ${hint}`}
      onPress={() => {
        click();
        onPress();
      }}
      style={({ pressed }) => [styles.tile, small && { minHeight: 112 }, main && { backgroundColor: colors.ink }, pressed && { transform: [{ scale: 0.97 }] }]}
    >
      <Icon name={icon} size={small ? 24 : 30} color={tone} weight="regular" />
      <View style={{ gap: 2 }}>
        <Text style={[type.h3, { color: tone }]}>{label}</Text>
        <Text style={[type.small, main && { color: colors.onInkMuted }]}>{hint}</Text>
      </View>
    </Pressable>
  );
}

function Line({ icon, label, hint, value, onPress }: { icon: IconName; label: string; hint: string; value?: number; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}. ${hint}`}
      onPress={() => {
        click();
        onPress();
      }}
      style={({ pressed }) => [styles.line, pressed && { transform: [{ scale: 0.985 }] }]}
    >
      <View style={styles.lineIcon}>
        <Icon name={icon} size={22} color={colors.ink} weight="regular" />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={type.h3}>{label}</Text>
        <Text style={type.small} numberOfLines={1}>
          {hint}
        </Text>
      </View>
      {value !== undefined && <Text style={type.h3}>{value}</Text>}
      <Icon name="forward" size={16} color={colors.muted} weight="bold" />
    </Pressable>
  );
}

/** Je nieuwste kleren aan een roede; veeg erlangs, of tik op een stuk. */
function Rod({ items }: { items: ClothingItem[] }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.hangers}>
      <View style={styles.bar} />
      {items.slice(0, SHOWN).map((i) => {
        const kind = HOOKS[i.category ?? ""];
        return (
          <Pressable key={i.id} accessibilityRole="button" accessibilityLabel={plainName(i)} onPress={() => router.push({ pathname: "/item/[id]", params: { id: i.id } })} style={({ pressed }) => [styles.hanger, pressed && { transform: [{ scale: 0.95 }] }]}>
            {kind && (
              <View style={styles.hook}>
                <Hanger kind={kind} width={kind === "shoulders" ? 54 : 46} />
              </View>
            )}
            <Cutout item={i} width={78} height={kind ? 92 : 64} align={kind ? "top" : "bottom"} style={{ marginTop: kind === "shoulders" ? 11 : kind ? 15 : 43 }} />
          </Pressable>
        );
      })}
      {items.length > SHOWN && (
        <Pressable accessibilityRole="button" onPress={() => router.navigate("/closet")} style={({ pressed }) => [styles.rest, pressed && { opacity: 0.5 }]}>
          <Text style={type.h2}>+{items.length - SHOWN}</Text>
          <Text style={type.small}>in je kast</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  wait: { height: 320, justifyContent: "center" },
  begin: { marginHorizontal: PAGE, padding: space.xl, borderRadius: radius.card, backgroundColor: colors.surface, alignItems: "center", gap: space.md },
  beginText: { textAlign: "center", color: colors.muted, marginBottom: space.xs },
  lane: { position: "absolute", top: 0, bottom: 0, backgroundColor: colors.surface },
  rod: { position: "absolute", top: 0, left: 0, right: 0, height: 1, backgroundColor: colors.ink },
  look: { position: "absolute", top: 0, justifyContent: "center" },
  side: { position: "absolute", top: 0, bottom: 34, alignItems: "center", gap: 4, paddingHorizontal: space.sm },
  center: { textAlign: "center" },
  action: { position: "absolute", top: 12, height: 50, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, borderRadius: radius.card, backgroundColor: colors.surface },
  main: { backgroundColor: colors.ink },
  settled: { backgroundColor: colors.bg, borderWidth: 1.5, borderColor: colors.ink },
  saying: { textAlign: "center", paddingHorizontal: PAGE },
  part: { paddingHorizontal: PAGE, marginTop: space.xxl, gap: space.md },
  partHead: { flexDirection: "row", alignItems: "center", gap: space.md },
  to: { flexDirection: "row", alignItems: "center", gap: 3 },
  pair: { flexDirection: "row", gap: space.md },
  tile: { flex: 1, minHeight: 136, gap: space.md, padding: space.lg, borderRadius: radius.card, backgroundColor: colors.surface },
  trials: { flexDirection: "row", alignItems: "center", gap: 6, padding: space.sm, paddingRight: space.lg, borderRadius: radius.card, borderWidth: 1, borderColor: colors.line },
  trial: { width: 50, height: 60, borderRadius: radius.sm, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
  line: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: space.md, paddingBottom: space.md, borderBottomWidth: 1, borderColor: colors.line },
  lineIcon: { width: 44, height: 44, borderRadius: radius.card, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
  bleed: { marginHorizontal: -PAGE, flexGrow: 0 },
  hangers: { paddingHorizontal: PAGE, gap: space.md, minWidth: "100%" },
  bar: { position: "absolute", left: 0, right: 0, top: 4, height: 1, backgroundColor: colors.ink },
  hanger: { width: 78, height: 116, alignItems: "center" },
  hook: { position: "absolute", top: 0, left: 0, right: 0, alignItems: "center" },
  rest: { width: 84, alignItems: "center", justifyContent: "center" },
});
