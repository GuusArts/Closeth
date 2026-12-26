import { router } from "expo-router";
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, { FadeInDown, LinearTransition } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";
import { Chip } from "@/components/Chip";
import { ChipRow } from "@/components/ChipRow";
import { Icon } from "@/components/Icon";
import { JobTile } from "@/components/JobTile";
import { ProfileButton } from "@/components/ProfileButton";
import { ScreenHeader } from "@/components/ScreenHeader";
import { ShopCard } from "@/components/ShopCard";
import { useItems, useShopItems } from "@/lib/data";
import { type Job, useIntake } from "@/lib/intake";
import { CATEGORY_ICONS } from "@/lib/icons";
import { useTabBarSpace } from "@/lib/layout";
import { openOutside } from "@/lib/outside";
import { openQuick } from "@/lib/quick";
import { SHOPS, useIdeas } from "@/lib/shop";
import { colors, fonts, PAGE, radius, space, type } from "@/lib/theme";

/** Om op te tikken als je nog geen idee hebt. */
const TRY = ["Leren jas", "Gebreide trui", "Wijde jeans", "Suède laarzen", "Wollen jas", "Linnen overhemd"];

/** Kleding van buiten je kast: zoek, plak een link of blader in een winkel, en probeer het bij wat je al hebt. */
export default function Shop() {
  const { width } = useWindowDimensions();
  const tabSpace = useTabBarSpace();
  const { data: wishes, loading } = useShopItems();
  const { data: owned } = useItems();
  const jobs = useIntake().filter((j) => j.product), mine = jobs.filter((j) => j.owned), tries = jobs.filter((j) => !j.owned);
  const { ideas, loading: thinking, error, refresh } = useIdeas(owned.length >= 3);
  const half = (width - PAGE * 2 - space.md) / 2, third = (width - PAGE * 2 - space.lg * 2) / 3;

  /** Opent een winkel in de app; in een browser kan dat niet en gaat hij ernaast open. */
  const visit = (url: string) => (Platform.OS === "web" ? openOutside(url) : router.push({ pathname: "/shop/browse", params: { url } }));

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: PAGE, paddingBottom: tabSpace, gap: space.lg }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <ScreenHeader title="Winkel" sub="Probeer het bij je eigen kleren voor je koopt" right={<ProfileButton />} />
        <Pressable accessibilityRole="search" accessibilityLabel="Zoek bij alle winkels" onPress={() => openQuick()} style={({ pressed }) => [styles.field, pressed && { transform: [{ scale: 0.985 }] }]}>
          <Icon name="search" size={20} color={colors.muted} weight="regular" />
          <Text style={styles.ask} numberOfLines={1}>
            Zoek bij alle winkels
          </Text>
          <Icon name="camera" size={21} color={colors.ink} weight="regular" />
        </Pressable>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.shops}>
              {SHOPS.map((s) => (
                <Pressable key={s.name} accessibilityRole="link" onPress={() => visit(s.url)} style={({ pressed }) => [styles.shop, pressed && { transform: [{ scale: 0.96 }] }]}>
                  <Text style={type.h3}>{s.name}</Text>
                </Pressable>
              ))}
            </ScrollView>

            {mine.length > 0 && <Text style={styles.heading}>Voor in je kast</Text>}
            {mine.length > 0 && <Hanging jobs={mine} width={third} />}
            {(tries.length > 0 || wishes.length > 0) && <Text style={styles.heading}>Op proef</Text>}
            {tries.length > 0 && <Hanging jobs={tries} width={third} />}
            {wishes.length > 0 && (
              <View style={styles.grid}>
                {wishes.filter((w) => !tries.some((j) => j.item?.id === w.id)).map((w) => (
                  <ShopCard key={w.id} item={w} width={half} />
                ))}
              </View>
            )}

            {!loading && jobs.length === 0 && wishes.length === 0 && (
              <View style={{ gap: space.md }}>
                <Text style={type.h2}>Hier hangt nog niets op proef</Text>
                <Text style={[type.body, { color: colors.muted }]}>Iets moois gezien? Zoek het op, tik erop, en je past het meteen aan het rek bij je eigen kleren.</Text>
                <ChipRow wrap>
                  {TRY.map((t) => (
                    <Chip key={t} label={t} onPress={() => openQuick(t.toLowerCase())} />
                  ))}
                </ChipRow>
              </View>
            )}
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
                <Pressable accessibilityRole="button" accessibilityLabel={`Zoek ${idea.name}`} onPress={() => openQuick(idea.query)} style={({ pressed }) => [styles.idea, pressed && { transform: [{ scale: 0.985 }] }]}>
                  <View style={styles.ideaIcon}>
                    <Icon name={CATEGORY_ICONS[idea.category] ?? "shop"} size={24} color={colors.ink} weight="regular" />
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
            {loading && <ActivityIndicator color={colors.ink} />}
      </ScrollView>
    </SafeAreaView>
  );
}

const Hanging = ({ jobs, width }: { jobs: Job[]; width: number }) => (
  <Animated.View layout={LinearTransition} style={[styles.grid, { columnGap: space.lg }]}>
    {jobs.map((job) => (
      <JobTile key={job.id} job={job} width={width} />
    ))}
  </Animated.View>
);

const styles = StyleSheet.create({
  heading: { ...type.h2, marginTop: space.md, marginBottom: -space.xs },
  root: { flex: 1, backgroundColor: colors.bg },
  field: { height: 54, flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.lg, borderRadius: radius.card, backgroundColor: colors.surface },
  ask: { flex: 1, fontFamily: fonts.bodyMedium, fontSize: 16, color: colors.muted },
  busy: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 56 },
  bleed: { marginHorizontal: -PAGE, flexGrow: 0 },
  shops: { paddingHorizontal: PAGE, gap: space.sm },
  shop: { minHeight: 44, justifyContent: "center", paddingHorizontal: space.lg, borderRadius: radius.round, backgroundColor: colors.surface },
  grid: { flexDirection: "row", flexWrap: "wrap", columnGap: space.md, rowGap: space.xl },
  idea: { flexDirection: "row", alignItems: "center", gap: space.md, paddingBottom: space.lg, borderBottomWidth: 1, borderColor: colors.line },
  ideaIcon: { width: 52, height: 52, borderRadius: radius.card, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
});
