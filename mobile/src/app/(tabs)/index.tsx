import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useEffectEvent, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, { FadeInDown, FadeOut, ZoomIn } from "react-native-reanimated";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "@/components/Button";
import { Hanger } from "@/components/Hanger";
import { Icon } from "@/components/Icon";
import { MiniLook } from "@/components/MiniLook";
import { ProfileButton } from "@/components/ProfileButton";
import { QUICK, QuickRow } from "@/components/Quick";
import { ScoreButton } from "@/components/ScoreButton";
import { fitWord, SCORE_DOT } from "@/components/ScoreDot";
import { ShortThread } from "@/components/Thread";
import { Alert } from "@/lib/alert";
import { errorMessage } from "@/lib/api";
import { useWardrobeChanges } from "@/lib/changes";
import { dayOf, localDay, tomorrow, unwear, wear } from "@/lib/daily";
import { useItems } from "@/lib/data";
import { click, done } from "@/lib/feel";
import { forgetIdeas, hungToday, nextIdea, noteHung, thinkAhead } from "@/lib/ideas";
import { keep, kept } from "@/lib/keep";
import { plainName } from "@/lib/names";
import { nudge } from "@/lib/nudge";
import { openQuick } from "@/lib/quick";
import { openRack, takeRack } from "@/lib/rack-request";
import { colors, PAGE, radius, space, TAB_BAR, type } from "@/lib/theme";
import { useDate, useToday, wishFor } from "@/lib/today";
import type { ClothingItem } from "@/lib/types";
import { useFit } from "@/lib/useFit";

/** Hoe hoog alles om je outfit heen is; wat overblijft is voor je kleren. */
const HEAD = 92, ACTIONS = 78, DOT_TOP = 7;
const LEAST = 236, MOST = 470;

const hello = (hour: number) => (hour < 6 ? "Goedenacht" : hour < 12 ? "Goedemorgen" : hour < 18 ? "Goedemiddag" : "Goedenavond");

export default function Home() {
  return <Start key={useDate()} />;
}

/** De voordeur: wat je vandaag aandoet, en vier dingen die nergens anders in de balk staan. Meer niet; het past op een scherm. */
function Start() {
  const { data: items, loading } = useItems();
  const today = useToday();
  const bottom = useSafeAreaInsets().bottom + TAB_BAR.height;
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
  const ids = look.items.map((i) => i.id).join(), tip = nudge(items), weather = today.weather;
  const plans = [weather && `${weather.feels}°, ${today.sky}`, today.occasion !== "gewoon" && today.title.toLowerCase(), look.kind === "plan" && "klaargelegd"].filter(Boolean).join(" · ");
  const scan = () => router.push({ pathname: "/scan", params: { place: "shop" } });

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingBottom: bottom }} showsVerticalScrollIndicator={false}>
        <View style={styles.head}>
          <View style={{ flex: 1 }}>
            <Text style={type.title} accessibilityRole="header">
              {hello(new Date().getHours())}
            </Text>
            {able && (
              <Pressable accessibilityRole="button" accessibilityLabel={`${plans || "Weer en plannen"}. Tik om te wijzigen`} hitSlop={12} onPress={() => openRack({ ask: true, items: look.items })} style={({ pressed }) => [styles.plans, pressed && { opacity: 0.5 }]}>
                <Text style={type.small}>{plans || "Wat ga je doen?"}</Text>
                <Icon name="down" size={12} color={colors.muted} weight="bold" />
              </Pressable>
            )}
          </View>
          <ProfileButton />
        </View>

        {loading && !items.length ? (
          <View style={styles.wait}>
            <ActivityIndicator color={colors.ink} />
          </View>
        ) : able ? (
          <>
            <Today look={look} bottom={bottom} onChanged={loadDays} />
            <QuickRow
              items={[
                { icon: "scan", label: "Scan label", say: "Scan een label in de winkel", onPress: scan },
                { icon: "tomorrow", label: days?.next.length ? "Ligt klaar" : "Morgen", say: days?.next.length ? "Je outfit voor morgen ligt klaar" : "Leg je outfit voor morgen klaar", onPress: () => openRack({ day: "morgen" }) },
                { icon: "cube", label: "In 3D", say: "Draai deze outfit in 3D", onPress: () => ids && router.push({ pathname: "/rondom", params: { ids } }) },
                { icon: "tryon", label: "Op je foto", say: "Pas kleren op je eigen foto", onPress: () => router.push("/tryon") },
              ]}
            />
          </>
        ) : (
          <View style={styles.begin}>
            <Hanger width={92} />
            <Text style={[type.display, { textAlign: "center" }]}>{items.length ? tip?.title : "Hier hangt straks je outfit"}</Text>
            <Button label={items.length ? (tip?.label ?? "Hang iets op") : "Hang je eerste stuk op"} icon="add" style={{ alignSelf: "stretch" }} onPress={() => openQuick(items.length ? tip?.query : {})} />
            <Pressable accessibilityRole="button" onPress={scan} hitSlop={12} style={({ pressed }) => pressed && { opacity: 0.5 }}>
              <Text style={type.link}>Of scan een label</Text>
            </Pressable>
          </View>
        )}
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
  return { items: list, kind, thinking, next, forget: () => setIdea(undefined) };
}

/** Je outfit van vandaag aan een klein rek. Tik op de kleren om zelf te kiezen. */
function Today({ look, bottom, onChanged }: { look: Look; bottom: number; onChanged: () => Promise<void> }) {
  const { width, height } = useWindowDimensions(), top = useSafeAreaInsets().top;
  const tall = Math.round(Math.min(MOST, Math.max(LEAST, height - top - bottom - HEAD - ACTIONS - QUICK))), lane = Math.round(Math.min(width * 0.72, tall * 0.66)), mid = width / 2;
  const ids = look.items.map((i) => i.id), key = ids.join();
  const { feedback, previous } = useFit(ids), score = (feedback ?? previous)?.score;
  const [saving, setSaving] = useState(false);
  const on = look.kind === "worn", gap = SCORE_DOT / 2 + space.md;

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
        <Pressable accessibilityRole="button" accessibilityLabel={ids.length ? `Je outfit: ${look.items.map(plainName).join(", ")}. ${score === undefined ? "" : `${fitWord(score)}. `}Open het rek om zelf te kiezen` : "Open het rek"} onPress={() => openRack({ items: look.items, day: "vandaag" })} style={({ pressed }) => [styles.look, { left: mid - lane / 2, width: lane, height: tall }, pressed && { transform: [{ scale: 0.98 }] }]}>
          {look.items.length ? (
            <Animated.View key={key} entering={FadeInDown.springify().damping(15).stiffness(150).mass(0.9)} exiting={FadeOut.duration(120)} style={{ position: "absolute", left: 10, top: 12 }}>
              <MiniLook items={look.items} width={lane - 20} height={tall - 26} />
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
          {look.thinking ? <ActivityIndicator color={colors.ink} /> : <Text style={type.h3}>Iets anders</Text>}
        </Pressable>
        <ScoreButton items={look.items} score={score} style={{ position: "absolute", left: mid - SCORE_DOT / 2, top: DOT_TOP }} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={on ? "Dit heb je aan. Tik om het ongedaan te maken" : "Dit doe ik aan"}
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
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  head: { minHeight: HEAD, flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: PAGE, paddingTop: space.sm },
  plans: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 5 },
  wait: { flex: 1, justifyContent: "center" },
  begin: { flex: 1, justifyContent: "center", alignItems: "center", gap: space.lg, paddingHorizontal: PAGE + space.md, paddingBottom: space.xxxl },
  lane: { position: "absolute", top: 0, bottom: 0, backgroundColor: colors.surface },
  rod: { position: "absolute", top: 0, left: 0, right: 0, height: 1, backgroundColor: colors.ink },
  look: { position: "absolute", top: 0, justifyContent: "center" },
  action: { position: "absolute", top: 12, height: 50, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, borderRadius: radius.card, backgroundColor: colors.surface },
  main: { backgroundColor: colors.ink },
  settled: { backgroundColor: colors.bg, borderWidth: 1.5, borderColor: colors.ink },
});
