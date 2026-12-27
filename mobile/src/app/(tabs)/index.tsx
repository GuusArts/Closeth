import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useEffectEvent, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { Hanger } from "@/components/Hanger";
import { Icon, type IconName } from "@/components/Icon";
import { MiniLook } from "@/components/MiniLook";
import { ProfileButton } from "@/components/ProfileButton";
import { SCORE_DOT, ScoreDot } from "@/components/ScoreDot";
import { useWardrobeChanges } from "@/lib/changes";
import { dayOf, localDay, tomorrow } from "@/lib/daily";
import { useItems } from "@/lib/data";
import { click } from "@/lib/feel";
import { forgetIdeas, hungToday, nextIdea, noteHung, thinkAhead } from "@/lib/ideas";
import { keep, kept } from "@/lib/keep";
import { plainName } from "@/lib/names";
import { nudge } from "@/lib/nudge";
import { openQuick } from "@/lib/quick";
import { openRack, takeRack } from "@/lib/rack-request";
import { colors, fonts, PAGE, radius, space, TAB_BAR, type } from "@/lib/theme";
import { useDate, useToday, wishFor } from "@/lib/today";
import type { ClothingItem } from "@/lib/types";
import { useFit } from "@/lib/useFit";

const HEAD = 88, GAP = space.md;

const hello = (hour: number) => (hour < 6 ? "Goedenacht" : hour < 12 ? "Goedemorgen" : hour < 18 ? "Goedemiddag" : "Goedenavond");

export default function Home() {
  return <Start key={useDate()} />;
}

/** Het begin: vijf grote knoppen die zeggen wat je hier kunt doen. Past op een scherm; je kleren zelf hangen in Kast en aan het rek. */
function Start() {
  const { data: items, loading } = useItems();
  const today = useToday();
  const { height } = useWindowDimensions(), insets = useSafeAreaInsets(), bottom = insets.bottom + TAB_BAR.height;
  const [days, setDays] = useState(() => {
    const before = kept<Days>("dagen");
    return before?.date === localDay() ? before : undefined;
  });
  const loadDays = useCallback(async () => {
    const [a, b] = await Promise.all([dayOf(localDay()), dayOf(tomorrow())]);
    const now: Days = { date: localDay(), worn: a.worn, plan: a.plan?.item_ids ?? [], next: b.plan?.item_ids ?? [] };
    keep("dagen", now);
    setDays(now);
  }, []);
  useFocusEffect(
    useCallback(() => {
      loadDays().catch(() => setDays((v) => v ?? { date: localDay(), worn: [], plan: [], next: [] }));
    }, [loadDays]),
  );

  const clean = items.filter((i) => !i.in_wash), has = (c: string) => clean.some((i) => i.category === c);
  const able = has("dress") || (has("top") && has("bottom"));
  const look = useLook(items, able, today, days);
  // Alles samen vult precies het scherm: de knop voor je outfit is het grootst.
  const room = height - insets.top - bottom - HEAD - GAP * 3, big = Math.round(Math.min(330, Math.max(190, room * 0.46))), tile = Math.round(Math.min(168, Math.max(108, (room - big) / 2)));

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: PAGE, gap: GAP, paddingBottom: bottom + GAP }} showsVerticalScrollIndicator={false}>
        <View style={styles.head}>
          <View style={{ flex: 1 }}>
            <Text style={type.title} accessibilityRole="header">
              {hello(new Date().getHours())}
            </Text>
            <Text style={type.small}>Wat wil je doen?</Text>
          </View>
          <ProfileButton />
        </View>
        <Outfit look={look} able={able} loading={loading && !items.length} items={items} height={big} said={[today.weather && `${today.weather.feels}°, ${today.sky}`, today.occasion !== "gewoon" && today.title.toLowerCase()].filter(Boolean).join(", ")} />
        <View style={styles.pair}>
          <Tile icon="add" label="Iets toevoegen" hint="Zoeken of een foto" height={tile} onPress={() => openQuick({}, "kast")} />
          <Tile icon="scan" label="Scan een label" hint="In de winkel" height={tile} onPress={() => router.push({ pathname: "/scan", params: { place: "shop" } })} />
        </View>
        <View style={styles.pair}>
          <Tile icon="tryon" label="Pas op je foto" hint="Zie hoe het jou staat" height={tile} onPress={() => router.push("/tryon")} />
          <Tile icon="tomorrow" label="Voor morgen" hint={days?.next.length ? "Je outfit ligt klaar" : "Leg je outfit klaar"} height={tile} onPress={() => openRack({ day: "morgen" })} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

/** Wat je op een dag aanhebt en wat er klaarligt, voor die dag en de dag erna. */
interface Days { date: string; worn: string[]; plan: string[]; next: string[] }
type Look = ReturnType<typeof useLook>;


/** Wat er vandaag op Start hangt: wat je aanhebt, anders wat je klaarlegde, anders een voorstel. */
function useLook(items: ClothingItem[], able: boolean, today: ReturnType<typeof useToday>, days?: { worn: string[]; plan: string[] }) {
  const [idea, setIdea] = useState(() => hungToday(today.occasion));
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
  const wearing = find(days?.worn), planned = find(days?.plan), asked = find(idea), free = asked.some((i) => i.in_wash) ? [] : asked;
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
    setIdea(hungToday(today.occasion));
  }
  useEffect(() => {
    // Pas als bekend is waar je heen gaat; eerder zou wat er hing vergeten worden.
    if (today.ready) noteHung(today.occasion, idea);
  }, [idea, today.occasion, today.ready]);
  // Hangt er al iets, dan bedenken we intussen het volgende.
  const ahead = useEffectEvent(() => thinkAhead(wishFor(today.occasion, today.asked, today.weather, items)));
  const idle = open && able && today.ready && list.length > 0 && !thinking;
  useEffect(() => {
    if (!idle) return;
    const timer = setTimeout(ahead, 1500);
    return () => clearTimeout(timer);
  }, [idle]);
  return { items: list, kind };
}

/** De grootste knop: links wat je kunt doen, rechts je outfit van vandaag. Opent het rek. */
function Outfit({ look, able, loading, items, height, said }: { look: Look; able: boolean; loading: boolean; items: ClothingItem[]; height: number; said: string }) {
  const width = useWindowDimensions().width - PAGE * 2, lane = Math.round(Math.min(width * 0.54, height * 0.84));
  const ids = look.items.map((i) => i.id), { feedback, previous } = useFit(ids), score = (feedback ?? previous)?.score;
  const tip = able || loading ? null : nudge(items);
  const title = tip ? (items.length ? tip.label : "Hang je eerste stuk op") : look.kind === "worn" ? "Dit heb je aan" : look.kind === "plan" ? "Dit ligt klaar" : "Kies je outfit";
  const hint = tip ? "Dan maak ik outfits voor je" : look.kind === "worn" ? "Tik om te wisselen" : said ? said.charAt(0).toUpperCase() + said.slice(1) : "Voor vandaag";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={tip ? title : `${title}. ${ids.length ? `Je outfit: ${look.items.map(plainName).join(", ")}` : ""}`}
      onPress={() => {
        click();
        if (tip) return openQuick(items.length && tip.query ? { query: tip.query } : {}, "kast");
        openRack(ids.length ? { items: look.items, day: "vandaag" } : { day: "vandaag" });
      }}
      style={({ pressed }) => [styles.outfit, { height }, pressed && styles.pressed]}
    >
      <View style={styles.say}>
        <Icon name="wardrobe" size={30} color={colors.onInk} weight="regular" />
        <View style={{ gap: 3 }}>
          <Text style={styles.saying}>{title}</Text>
          <Text style={[type.small, { color: colors.onInkMuted }]}>{hint}</Text>
        </View>
      </View>
      <View style={[styles.lane, { width: lane }]}>
        {tip ? (
          <Hanger width={96} />
        ) : look.items.length ? (
          <Animated.View key={ids.join()} entering={FadeIn.duration(220)} exiting={FadeOut.duration(120)} style={{ position: "absolute", left: 18, top: 8 }}>
            <MiniLook items={look.items} width={lane - 26} height={height - 16} />
          </Animated.View>
        ) : (
          <ActivityIndicator color={colors.ink} />
        )}
      </View>
      {!tip && ids.length > 0 && (
        <View style={{ position: "absolute", right: lane - SCORE_DOT / 2, top: space.lg }}>
          <ScoreDot score={score} />
        </View>
      )}
    </Pressable>
  );
}

/** Een grote knop: een tekening, wat hij doet, en in een paar woorden wat je eraan hebt. */
function Tile({ icon, label, hint, height, onPress }: { icon: IconName; label: string; hint: string; height: number; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}. ${hint}`}
      onPress={() => {
        click();
        onPress();
      }}
      style={({ pressed }) => [styles.tile, { height }, pressed && styles.pressed]}
    >
      <View style={{ height: 30 }}>
        <Icon name={icon} size={30} color={colors.ink} weight="regular" />
      </View>
      <View style={{ gap: 2 }}>
        <Text style={styles.label} numberOfLines={1} adjustsFontSizeToFit>
          {label}
        </Text>
        <Text style={type.small} numberOfLines={1}>
          {hint}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  head: { height: HEAD - GAP, flexDirection: "row", alignItems: "center", gap: space.md, paddingTop: space.sm },
  pressed: { transform: [{ scale: 0.97 }] },
  outfit: { flexDirection: "row", borderRadius: radius.sheet, overflow: "hidden", backgroundColor: colors.surface },
  say: { flex: 1, justifyContent: "space-between", padding: space.lg, backgroundColor: colors.ink },
  saying: { fontFamily: fonts.bodySemi, fontSize: 24, lineHeight: 28, letterSpacing: -0.5, color: colors.onInk },
  lane: { alignItems: "center", justifyContent: "center" },
  pair: { flexDirection: "row", gap: GAP },
  tile: { flex: 1, justifyContent: "space-between", paddingHorizontal: space.lg, paddingVertical: space.md + 2, borderRadius: radius.sheet, backgroundColor: colors.surface },
  label: { fontFamily: fonts.bodySemi, fontSize: 17, lineHeight: 21, letterSpacing: -0.2, color: colors.ink },
});
