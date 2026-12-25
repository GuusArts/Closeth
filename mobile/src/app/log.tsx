import { router } from "expo-router";
import { useMemo } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { Cutout } from "@/components/Cutout";
import { EmptyState } from "@/components/EmptyState";
import { Screen } from "@/components/Screen";
import { SectionHeader } from "@/components/SectionHeader";
import { Alert } from "@/lib/alert";
import { errorMessage } from "@/lib/api";
import { dayLabel, localDay, unwear } from "@/lib/daily";
import { useItems, useWears } from "@/lib/data";
import { colors, fonts, radius, space, type } from "@/lib/theme";
import type { ClothingItem } from "@/lib/types";

const DAYS = 90;
const since = () => localDay(new Date(Date.now() - DAYS * 86_400_000));

/** Draaglogboek: wat je per dag droeg, en wat er blijft hangen. */
export default function Log() {
  const { data: items } = useItems();
  const { data: wears, loading, reload } = useWears(since());

  const days = useMemo(() => {
    const byId = new Map(items.map((i) => [i.id, i]));
    const map = new Map<string, ClothingItem[]>();
    for (const w of wears) {
      const item = byId.get(w.item_id);
      if (item) map.set(w.worn_on, [...(map.get(w.worn_on) ?? []), item]);
    }
    return [...map];
  }, [items, wears]);
  // Pas zinvol als je het logboek een beetje gebruikt.
  const resting = days.length < 3 ? [] : items.filter((i) => !i.last_worn || i.last_worn < since()).slice(0, 12);
  const most = [...items].filter((i) => i.times_worn > 1).sort((a, b) => b.times_worn - a.times_worn).slice(0, 5);

  function remove(day: string, list: ClothingItem[]) {
    Alert.alert(`${dayLabel(day)} wissen?`, "Je kleding en outfits blijven gewoon bestaan.", [
      { text: "Annuleren", style: "cancel" },
      {
        text: "Wissen",
        style: "destructive",
        onPress: () => unwear(list.map((i) => i.id), day).then(reload).catch((err) => Alert.alert("Wissen mislukt", errorMessage(err))),
      },
    ]);
  }

  if (loading) return <ActivityIndicator style={{ marginTop: 80 }} color={colors.ink} />;
  if (days.length === 0) {
    return (
      <Screen edges={["bottom"]}>
        <EmptyState
          icon="log"
          title="Nog niets genoteerd"
          text="Open een outfit en tik op 'Dit draag ik vandaag'. Dan zie je hier wat je vaak draagt en wat blijft hangen."
        />
      </Screen>
    );
  }

  const row = (item: ClothingItem) => (
    <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={item.name ?? "Kledingstuk"} onPress={() => router.push({ pathname: "/item/[id]", params: { id: item.id } })}>
      <Cutout item={item} width={68} height={82} />
    </Pressable>
  );
  return (
    <Screen edges={["bottom"]}>
      {days.map(([day, list]) => (
        <View key={day} style={styles.day}>
          <View style={styles.head}>
            <Text style={type.h2}>{dayLabel(day)}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={`${dayLabel(day)} wissen`} hitSlop={14} onPress={() => remove(day, list)}>
              <Text style={styles.link}>Wis</Text>
            </Pressable>
          </View>
          <View style={styles.pieces}>{list.map(row)}</View>
        </View>
      ))}

      {most.length > 0 && (
        <>
          <SectionHeader title="Het vaakst gedragen" />
          {most.map((i) => (
            <View key={i.id} style={styles.most}>
              <Cutout item={i} width={44} height={52} />
              <Text style={[type.bodyMedium, { flex: 1 }]} numberOfLines={1}>
                {i.name ?? "Kledingstuk"}
              </Text>
              <Text style={styles.count}>{i.times_worn}×</Text>
            </View>
          ))}
        </>
      )}
      {resting.length > 0 && (
        <>
          <SectionHeader title="Hangt al even" />
          <Text style={[type.small, { marginBottom: space.md }]}>Drie maanden niet gedragen. Closeth geeft deze stukken voorrang.</Text>
          <View style={styles.pieces}>{resting.map(row)}</View>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  day: { marginTop: space.lg, padding: space.lg, gap: space.md, borderRadius: radius.card, backgroundColor: colors.surface },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  link: { ...type.small, color: colors.ink, textDecorationLine: "underline" },
  pieces: { flexDirection: "row", flexWrap: "wrap", gap: space.md },
  most: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 60 },
  count: { fontFamily: fonts.bodySemi, fontSize: 17, lineHeight: 23, color: colors.ink },
});
