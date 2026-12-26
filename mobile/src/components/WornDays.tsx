import { router } from "expo-router";
import { useMemo } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { Alert } from "@/lib/alert";
import { errorMessage } from "@/lib/api";
import { dayLabel, localDay, putBack, setWash, tomorrow, unwear, washable } from "@/lib/daily";
import { useItems, usePlans, useWears } from "@/lib/data";
import { click, done } from "@/lib/feel";
import { capital, plainName } from "@/lib/names";
import { colors, fonts, radius, space, type } from "@/lib/theme";
import type { ClothingItem } from "@/lib/types";
import { Button } from "./Button";
import { Cutout } from "./Cutout";
import { EmptyState } from "./EmptyState";
import { SectionHeader } from "./SectionHeader";

const DAYS = 90;
const since = () => localDay(new Date(Date.now() - DAYS * 86_400_000));

/** Wat er klaarligt voor morgen, wat je per dag droeg, en wat er blijft hangen. */
export function WornDays() {
  const { data: items, reload: reloadItems } = useItems();
  const { data: wears, loading, reload } = useWears(since());
  const { data: plans, reload: reloadPlans } = usePlans(tomorrow());

  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const days = useMemo(() => {
    const map = new Map<string, ClothingItem[]>();
    for (const w of wears) {
      const item = byId.get(w.item_id);
      if (item) map.set(w.worn_on, [...(map.get(w.worn_on) ?? []), item]);
    }
    return [...map];
  }, [byId, wears]);
  // Pas zinvol als je dit een beetje bijhoudt.
  const resting = days.length < 3 ? [] : items.filter((i) => !i.last_worn || i.last_worn < since()).slice(0, 12);
  const most = [...items].filter((i) => i.times_worn > 1).sort((a, b) => b.times_worn - a.times_worn).slice(0, 5);

  function remove(day: string, list: ClothingItem[]) {
    Alert.alert(`${capital(dayLabel(day))} wissen?`, "Je kleding en outfits blijven gewoon bestaan.", [
      { text: "Annuleren", style: "cancel" },
      {
        text: "Wissen",
        style: "destructive",
        onPress: () => unwear(list.map((i) => i.id), day).then(() => Promise.all([reload(), reloadItems()])).catch((err) => Alert.alert("Wissen mislukt", errorMessage(err))),
      },
    ]);
  }
  async function wash(list: ClothingItem[], inWash: boolean) {
    click();
    try {
      await setWash(list.map((i) => i.id), inWash);
      done();
    } catch (err) {
      Alert.alert("Opslaan mislukt", errorMessage(err));
    }
  }

  if (loading) return <ActivityIndicator style={{ marginTop: space.xxl }} color={colors.ink} />;
  if (days.length === 0 && plans.length === 0) {
    return (
      <EmptyState
        icon="log"
        title="Nog niets gedragen"
        text="Tik op het rek op 'Dit doe ik aan'. Dan zie je hier wat je vaak draagt, wat blijft hangen en wat in de was moet."
        action={<Button label="Naar het rek" icon="wardrobe" onPress={() => router.navigate("/(tabs)")} />}
      />
    );
  }

  const piece = (item: ClothingItem) => (
    <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={plainName(item)} onPress={() => router.push({ pathname: "/item/[id]", params: { id: item.id } })} style={item.in_wash && { opacity: 0.35 }}>
      <Cutout item={item} width={68} height={82} />
    </Pressable>
  );
  const link = (label: string, spoken: string, onPress: () => void) => (
    <Pressable accessibilityRole="button" accessibilityLabel={spoken} hitSlop={12} onPress={onPress}>
      <Text style={styles.link}>{label}</Text>
    </Pressable>
  );
  return (
    <View>
      {plans.map((p) => {
        const list = p.item_ids.flatMap((id) => byId.get(id) ?? []);
        if (!list.length) return null;
        return (
          <View key={p.day} style={styles.day}>
            <View style={styles.head}>
              <Text style={type.h2}>Klaar voor {dayLabel(p.day).toLowerCase()}</Text>
              {link("Hang terug", "Weer terughangen", () => putBack(p.day).then(reloadPlans).catch((err) => Alert.alert("Terughangen mislukt", errorMessage(err))))}
            </View>
            <View style={styles.pieces}>{list.map(piece)}</View>
          </View>
        );
      })}
      {days.map(([day, list]) => {
        const dirty = list.filter(washable), todo = dirty.filter((i) => !i.in_wash);
        return (
          <View key={day} style={styles.day}>
            <View style={styles.head}>
              <Text style={[type.h2, { flex: 1 }]}>{capital(dayLabel(day))}</Text>
              {dirty.length > 0 && link(todo.length ? "In de was" : "Weer schoon", todo.length ? `Wat je ${dayLabel(day)} droeg in de was` : "Deze kleren zijn weer schoon", () => wash(todo.length ? todo : dirty, todo.length > 0))}
              {link("Wis", `${dayLabel(day)} wissen`, () => remove(day, list))}
            </View>
            <View style={styles.pieces}>{list.map(piece)}</View>
          </View>
        );
      })}

      {most.length > 0 && (
        <>
          <SectionHeader title="Het vaakst gedragen" />
          {most.map((i) => (
            <Pressable key={i.id} accessibilityRole="button" onPress={() => router.push({ pathname: "/item/[id]", params: { id: i.id } })} style={({ pressed }) => [styles.most, pressed && { opacity: 0.6 }]}>
              <Cutout item={i} width={44} height={52} />
              <Text style={[type.bodyMedium, { flex: 1 }]} numberOfLines={1}>
                {plainName(i)}
              </Text>
              <Text style={styles.count}>{i.times_worn}×</Text>
            </Pressable>
          ))}
        </>
      )}
      {resting.length > 0 && (
        <>
          <SectionHeader title="Hangt al even" />
          <Text style={[type.small, { marginBottom: space.md }]}>Drie maanden niet gedragen. Closeth geeft deze stukken voorrang.</Text>
          <View style={styles.pieces}>{resting.map(piece)}</View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  day: { marginBottom: space.lg, padding: space.lg, gap: space.md, borderRadius: radius.card, backgroundColor: colors.surface },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: space.lg },
  link: { ...type.small, color: colors.ink, textDecorationLine: "underline" },
  pieces: { flexDirection: "row", flexWrap: "wrap", gap: space.md },
  most: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 60 },
  count: { fontFamily: fonts.bodySemi, fontSize: 17, lineHeight: 23, color: colors.ink },
});
