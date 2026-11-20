import { useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Button } from "@/components/Button";
import { Screen } from "@/components/Screen";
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
    <Screen>
      <Text style={[type.title, { marginTop: space.lg }]} accessibilityRole="header">
        Profiel
      </Text>
      <Text style={type.small}>{session?.user.email}</Text>

      <View style={styles.stats}>
        <Stat label="Kledingstukken" value={items.length} />
        <Stat label="Outfits" value={outfits.length} />
      </View>

      <SectionHeader title="Virtueel passen vandaag" />
      <View style={styles.card}>
        <Text style={type.bodyMedium}>
          {used} van {limit} gebruikt
        </Text>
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

      <Button label="Uitloggen" icon="log-out" variant="danger" onPress={() => supabase.auth.signOut()} style={{ marginTop: space.xxl }} />
    </Screen>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={type.small}>{label}</Text>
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
    borderWidth: 1,
    borderColor: colors.line,
    gap: 2,
  },
  statValue: { fontFamily: fonts.heading, fontSize: 28, color: colors.ink },
  card: {
    gap: space.sm,
    padding: space.lg,
    borderRadius: radius.card,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.accentSoft, overflow: "hidden" },
  fill: { height: 8, borderRadius: 4, backgroundColor: colors.accent },
  row: { flexDirection: "row", justifyContent: "space-between", minHeight: 32, alignItems: "center" },
});
