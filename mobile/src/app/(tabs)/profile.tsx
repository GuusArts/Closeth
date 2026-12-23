import { router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Button } from "@/components/Button";
import { Screen } from "@/components/Screen";
import { ScreenHeader } from "@/components/ScreenHeader";
import { useTabBarSpace } from "@/lib/layout";
import { SectionHeader } from "@/components/SectionHeader";
import { useAuth } from "@/lib/auth";
import { tryOnsUsedToday, useItems, useOutfits, useProfile } from "@/lib/data";
import { supabase } from "@/lib/supabase";
import { CATEGORIES, CATEGORY_LABELS } from "@/lib/taxonomy";
import { colors, fonts, radius, space, type } from "@/lib/theme";

export default function Profile() {
  const { session } = useAuth();
  const { data: profile } = useProfile();
  const { data: items } = useItems();
  const { data: outfits } = useOutfits();
  const [used, setUsed] = useState(0);
  const tabSpace = useTabBarSpace();

  useFocusEffect(
    useCallback(() => {
      tryOnsUsedToday().then(setUsed);
    }, []),
  );

  const counts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const i of items) if (i.category) map[i.category] = (map[i.category] ?? 0) + 1;
    return map;
  }, [items]);

  const limit = profile?.daily_tryon_limit ?? 5;
  const pct = Math.min(1, used / limit);

  return (
    <Screen bottomSpace={tabSpace}>
      <ScreenHeader eyebrow={session?.user.email ?? "Account"} title="Profiel" />

      <View style={styles.stats}>
        <Stat label="Kledingstukken" value={items.length} />
        <Stat label="Outfits" value={outfits.length} />
      </View>

      <Button label="Draaglogboek" icon="log" variant="secondary" onPress={() => router.push("/log")} style={{ marginTop: space.md }} />

      <SectionHeader title="Virtueel passen vandaag" />
      <View style={styles.card}>
        <View style={styles.usage}>
          <Text style={styles.usageValue}>{used}</Text>
          <Text style={type.small}>van {limit} gebruikt</Text>
        </View>
        <View
          style={styles.track}
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 0, max: limit, now: used }}
        >
          <View style={[styles.fill, { width: `${pct * 100}%` }]} />
        </View>
        <Text style={type.small}>Het tegoed wordt per 24 uur vernieuwd.</Text>
      </View>

      <SectionHeader title="Mijn kast" />
      <View style={styles.card}>
        {CATEGORIES.map((c) => (
          <View key={c} style={styles.row}>
            <Text style={type.body}>{CATEGORY_LABELS[c]}</Text>
            <Text style={type.bodyMedium}>{counts[c] ?? 0}</Text>
          </View>
        ))}
      </View>

      <SectionHeader title="Proefkamer" />
      <View style={styles.card}>
        <Text style={type.body}>Je kleren in 3D op een gebreid maatje. Nog in ontwikkeling, dus het staat hier apart.</Text>
        <Button label="Probeer 3D" variant="secondary" onPress={() => router.push("/rondom")} />
      </View>

      <Button label="Uitloggen" icon="signOut" variant="danger" onPress={() => supabase.auth.signOut()} style={{ marginTop: space.xxl }} />
    </Screen>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={type.label}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  stats: { flexDirection: "row", gap: space.md, marginTop: space.xl },
  stat: {
    flex: 1,
    padding: space.lg,
    borderRadius: radius.card,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    gap: space.xs,
  },
  statValue: { fontFamily: fonts.display, fontSize: 44, lineHeight: 46, color: colors.ink },
  usage: { flexDirection: "row", alignItems: "baseline", gap: space.sm },
  usageValue: { fontFamily: fonts.display, fontSize: 36, lineHeight: 38, color: colors.ink },
  card: {
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.card,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  track: { height: 4, borderRadius: 2, backgroundColor: colors.surfaceAlt, overflow: "hidden" },
  fill: { height: 4, borderRadius: 2, backgroundColor: colors.primary },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    minHeight: 44,
    alignItems: "center",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
});
