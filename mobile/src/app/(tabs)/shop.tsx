import { router } from "expo-router";
import { useRef } from "react";
import { ActivityIndicator, Platform, Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";
import { Chip } from "@/components/Chip";
import { ChipRow } from "@/components/ChipRow";
import { Icon, type IconName } from "@/components/Icon";
import { ProfileButton } from "@/components/ProfileButton";
import { ScreenHeader } from "@/components/ScreenHeader";
import { TrialCard } from "@/components/TrialCard";
import { formatPrice } from "@/lib/api";
import { useItems, useShopItems } from "@/lib/data";
import { click } from "@/lib/feel";
import { grabPasted, grabPhoto } from "@/lib/grab";
import { useIntake } from "@/lib/intake";
import { CATEGORY_ICONS } from "@/lib/icons";
import { useTabBarSpace } from "@/lib/layout";
import { openOutside } from "@/lib/outside";
import { type Grabbed, openQuick } from "@/lib/quick";
import { SHOPS, useIdeas } from "@/lib/shop";
import { colors, fonts, PAGE, radius, space, type } from "@/lib/theme";
import type { ClothingItem } from "@/lib/types";
import { bestBuy, useVerdicts } from "@/lib/verdict";

/** Om op te tikken als je nog geen idee hebt. */
const TRY = ["Leren jas", "Gebreide trui", "Wijde jeans", "Suède laarzen", "Wollen jas", "Linnen overhemd"];

/** Wat alles op proef samen kost, als het in dezelfde munt is. */
function together(items: ClothingItem[]): string | undefined {
  const priced = items.filter((i) => i.price != null), coin = priced[0]?.currency;
  if (priced.length < 2 || priced.some((i) => i.currency !== coin)) return undefined;
  return formatPrice({ price: priced.reduce((n, i) => n + i.price!, 0), currency: coin ?? null });
}

/** Onderweg langs de winkels: foto, link of label erin, en je ziet meteen of het bij je eigen kleren past. */
export default function Shop() {
  const tabSpace = useTabBarSpace();
  const scroll = useRef<ScrollViewInstance>(null);
  const { data: wishes, loading } = useShopItems();
  const { data: owned } = useItems();
  const jobs = useIntake().filter((j) => !j.owned);
  const verdicts = useVerdicts(wishes.filter((w) => w.ai_status !== "pending" && w.ai_status !== "processing" && w.category).map((w) => w.id));
  const { ideas, loading: thinking, error, refresh } = useIdeas(owned.length >= 3);

  // Wat er net bij kwam staat bovenaan, en houdt zijn plek als het klaar is.
  const trials = [
    ...jobs.map((job) => ({ key: job.id, job, item: wishes.find((w) => w.id === job.item?.id) ?? (job.state === "done" ? job.item : undefined) })),
    ...wishes.filter((w) => !jobs.some((j) => j.item?.id === w.id)).map((item) => ({ key: item.id, job: undefined, item })),
  ];
  const best = bestBuy(wishes.flatMap((w) => verdicts.of(w.id) ?? [])), total = together(wishes);

  /** Opent een winkel in de app; in een browser kan dat niet en gaat hij ernaast open. */
  const visit = (url: string) => (Platform.OS === "web" ? openOutside(url) : router.push({ pathname: "/shop/browse", params: { url } }));
  function open(start?: string | Grabbed) {
    scroll.current?.scrollTo({ y: 0, animated: false });
    openQuick(start, "shop");
  }
  async function grab(what: () => Promise<Grabbed | undefined>) {
    click();
    const got = await what();
    if (got) open(got);
  }

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <ScrollView ref={scroll} contentContainerStyle={{ paddingHorizontal: PAGE, paddingBottom: tabSpace, gap: space.lg }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <ScreenHeader title="Shoppen" sub="Past het bij wat je al hebt?" right={<ProfileButton />} />

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Scan een label, je staat in de winkel"
          onPress={() => {
            click();
            router.push({ pathname: "/scan", params: { place: "shop" } });
          }}
          style={({ pressed }) => [styles.scan, pressed && { transform: [{ scale: 0.98 }] }]}
        >
          <Icon name="scan" size={30} color={colors.onInk} weight="regular" />
          <View style={{ flex: 1 }}>
            <Text style={[type.h2, { color: colors.onInk }]}>Scan een label</Text>
            <Text style={[type.small, { color: colors.onInkMuted }]}>Ik lees het kaartje en zoek het stuk erbij</Text>
          </View>
        </Pressable>
        <View style={styles.ways}>
          <Way icon="camera" label="Maak een foto" hint="van het stuk zelf" onPress={() => grab(grabPhoto)} />
          <Way icon="paste" label="Plak een link" hint="uit een webshop" onPress={() => grab(grabPasted)} />
        </View>
        <Pressable accessibilityRole="search" accessibilityLabel="Zoek bij alle winkels" onPress={() => open()} style={({ pressed }) => [styles.field, pressed && { transform: [{ scale: 0.985 }] }]}>
          <Icon name="search" size={20} color={colors.muted} weight="regular" />
          <Text style={styles.ask} numberOfLines={1}>
            Merk, naam of code van het label
          </Text>
        </Pressable>

        {trials.length > 0 && (
          <View style={styles.head}>
            <Text style={[type.h2, { flex: 1 }]} accessibilityRole="header">
              Op proef
            </Text>
            {total && <Text style={type.small}>samen {total}</Text>}
          </View>
        )}
        {verdicts.error && (
          <Pressable accessibilityRole="button" onPress={verdicts.retry}>
            <Text style={type.small}>{verdicts.error} Tik om het nog eens te proberen.</Text>
          </Pressable>
        )}
        {trials.map((t) => (
          <TrialCard key={t.key} item={t.item} job={t.job} verdict={t.item && verdicts.of(t.item.id)} closet={owned} best={t.item !== undefined && t.item.id === best} />
        ))}

        {!loading && trials.length === 0 && (
          <View style={{ gap: space.md, marginTop: space.md }}>
            <Text style={type.h2}>Iets moois gezien?</Text>
            <Text style={[type.body, { color: colors.muted }]}>Hang het hier op proef. Ik leg het naast je eigen kleren en zeg eerlijk of je het moet kopen.</Text>
            <ChipRow wrap>
              {TRY.map((t) => (
                <Chip key={t} label={t} onPress={() => open(t.toLowerCase())} />
              ))}
            </ChipRow>
          </View>
        )}
        {loading && trials.length === 0 && <ActivityIndicator color={colors.ink} />}

        {(ideas || thinking || error) && <Text style={styles.heading}>Dit mist nog in je kast</Text>}
        {thinking && !ideas && (
          <View style={styles.busy}>
            <ActivityIndicator color={colors.ink} />
            <Text style={type.body}>Je kast doorkijken…</Text>
          </View>
        )}
        {error && !ideas && (
          <Pressable accessibilityRole="button" onPress={refresh}>
            <Text style={type.body}>{error} Tik om het nog eens te proberen.</Text>
          </Pressable>
        )}
        {ideas?.map((idea, i) => (
          <Animated.View key={idea.name} entering={FadeInDown.delay(i * 60).springify().damping(18).stiffness(170).mass(1)}>
            <Pressable accessibilityRole="button" accessibilityLabel={`Zoek ${idea.name}`} onPress={() => open(idea.query)} style={({ pressed }) => [styles.idea, pressed && { transform: [{ scale: 0.985 }] }]}>
              <View style={styles.ideaIcon}>
                <Icon name={CATEGORY_ICONS[idea.category] ?? "bag"} size={24} color={colors.ink} weight="regular" />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={type.h3}>{idea.name}</Text>
                <Text style={type.small} numberOfLines={3}>
                  {idea.reasoning}
                </Text>
              </View>
              <Icon name="forward" size={18} color={colors.muted} weight="bold" />
            </Pressable>
          </Animated.View>
        ))}

        <Text style={styles.heading}>Rondkijken</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.shops}>
          {SHOPS.map((s) => (
            <Pressable key={s.name} accessibilityRole="link" onPress={() => visit(s.url)} style={({ pressed }) => [styles.shop, pressed && { transform: [{ scale: 0.96 }] }]}>
              <Text style={type.h3}>{s.name}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </ScrollView>
    </SafeAreaView>
  );
}

function Way({ icon, label, hint, onPress }: { icon: IconName; label: string; hint: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}, ${hint}`} onPress={onPress} style={({ pressed }) => [styles.way, pressed && { transform: [{ scale: 0.97 }] }]}>
      <Icon name={icon} size={26} color={colors.ink} weight="regular" />
      <View>
        <Text style={type.h3}>{label}</Text>
        <Text style={type.small}>{hint}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  scan: { minHeight: 88, flexDirection: "row", alignItems: "center", gap: space.lg, paddingHorizontal: space.lg, borderRadius: radius.card, backgroundColor: colors.ink },
  ways: { flexDirection: "row", gap: space.md, marginTop: -space.xs },
  way: { flex: 1, height: 104, justifyContent: "space-between", padding: space.lg, borderRadius: radius.card, backgroundColor: colors.surface },
  field: { height: 54, flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.lg, borderRadius: radius.card, backgroundColor: colors.surface, marginTop: -space.xs },
  ask: { flex: 1, fontFamily: fonts.bodyMedium, fontSize: 16, color: colors.muted },
  head: { flexDirection: "row", alignItems: "baseline", gap: space.md, marginTop: space.md },
  heading: { ...type.h2, marginTop: space.md },
  busy: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 56 },
  bleed: { marginHorizontal: -PAGE, flexGrow: 0 },
  shops: { paddingHorizontal: PAGE, gap: space.sm },
  shop: { minHeight: 44, justifyContent: "center", paddingHorizontal: space.lg, borderRadius: radius.round, backgroundColor: colors.surface },
  idea: { flexDirection: "row", alignItems: "center", gap: space.md, paddingBottom: space.lg, borderBottomWidth: 1, borderColor: colors.line },
  ideaIcon: { width: 52, height: 52, borderRadius: radius.card, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
});
