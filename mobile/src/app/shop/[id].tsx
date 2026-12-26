import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "@/components/Button";
import { IconButton } from "@/components/IconButton";
import { ItemStage } from "@/components/ItemStage";
import { PieceChoice } from "@/components/PieceChoice";
import { MiniLook } from "@/components/MiniLook";
import { ScoreDot } from "@/components/ScoreDot";
import { StatusBadge } from "@/components/StatusBadge";
import { Alert } from "@/lib/alert";
import { errorMessage, formatPrice, markOwned, removeSuggestion } from "@/lib/api";
import { wardrobeChanged } from "@/lib/changes";
import { useItem, useItems } from "@/lib/data";
import { done } from "@/lib/feel";
import { forgetItem } from "@/lib/intake";
import { plainName } from "@/lib/names";
import { openOutside } from "@/lib/outside";
import { hangOnRack } from "@/lib/rack-request";
import { colors, fonts, PAGE, radius, space, type } from "@/lib/theme";
import { opinion, useVerdicts } from "@/lib/verdict";

/** Een stuk dat je op proef hebt: zou je het kopen, en hoe draag je het met je eigen kleren? */
export default function ShopItem() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: item, loading, reload } = useItem(id);
  const { data: closet } = useItems();
  const verdict = useVerdicts(item?.category ? [id] : []).of(id);
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState<"owned" | "delete" | null>(null);
  const [taking, setTaking] = useState(false);

  if (loading && !item) return <ActivityIndicator style={{ marginTop: 80 }} color={colors.ink} />;
  if (!item) return <Text style={[type.body, { padding: space.xl }]}>Dit stuk is er niet meer.</Text>;
  const price = formatPrice(item), o = verdict && opinion(verdict), name = plainName(item);
  const looks = (verdict?.outfits ?? [])
    .map((v) => ({ score: v.score, items: v.item_ids.flatMap((i) => (i === item.id ? item : closet.find((c) => c.id === i)) ?? []) }))
    .filter((v) => v.items.length >= 2);

  async function buy() {
    if (!item) return;
    setBusy("owned");
    try {
      await markOwned(item.id);
      forgetItem(item.id);
      done();
      wardrobeChanged();
      router.replace({ pathname: "/item/[id]", params: { id: item.id } });
    } catch (err) {
      Alert.alert("Opslaan mislukt", errorMessage(err));
      setBusy(null);
    }
  }

  async function drop() {
    if (!item) return;
    setBusy("delete");
    try {
      await removeSuggestion(item);
      forgetItem(item.id);
      wardrobeChanged();
      router.back();
    } catch (err) {
      Alert.alert("Weghalen mislukt", errorMessage(err));
      setBusy(null);
    }
  }

  const visit = () => (Platform.OS === "web" ? openOutside(item.shop_url!) : router.push({ pathname: "/shop/browse", params: { url: item.shop_url! } }));
  return (
    <ScrollView style={styles.root} contentContainerStyle={{ paddingHorizontal: PAGE, paddingTop: insets.top + space.sm, paddingBottom: insets.bottom + space.xxxl, gap: space.md }}>
      <IconButton icon="back" accessibilityLabel="Terug" onPress={() => router.back()} />
      <ItemStage key={`${item.id}${item.cutout_path}`} item={item} width={width - PAGE * 2} busy={taking} />
      <PieceChoice item={item} disabled={busy !== null} onBusy={setTaking} onTaken={reload} />
      <View style={styles.title}>
        <Text style={[type.display, { flex: 1 }]} accessibilityRole="header">
          {name}
        </Text>
        {price && <Text style={type.h2}>{price}</Text>}
      </View>
      <Text style={type.small}>{[item.shop_title, item.shop_source].filter(Boolean).join(", bij ")}</Text>
      <StatusBadge status={item.ai_status} />
      {item.reasoning && <Text style={type.body}>{item.reasoning}</Text>}
      {o && (
        <Animated.View entering={FadeInDown.duration(260)} style={styles.verdict}>
          {o.score !== undefined && <ScoreDot score={o.score} />}
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={type.h2}>{o.title}</Text>
            <Text style={type.body}>{o.text}</Text>
          </View>
        </Animated.View>
      )}
      {looks.length > 0 && (
        <>
          <Text style={[type.h2, { marginTop: space.md }]} accessibilityRole="header">
            Zo draag je het
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.looks}>
            {looks.map((l, i) => (
              <Animated.View key={l.items.map((x) => x.id).join()} entering={FadeInDown.delay(80 + i * 70).springify().damping(18).stiffness(170).mass(1)}>
                <Pressable accessibilityRole="button" accessibilityLabel={`Hang deze outfit aan het rek: ${l.items.map(plainName).join(", ")}`} onPress={() => hangOnRack(l.items)} style={({ pressed }) => [styles.look, pressed && { transform: [{ scale: 0.97 }] }]}>
                  <MiniLook items={l.items} width={LOOK - 16} height={LOOK * 1.32 - 16} />
                  {l.score !== null && (
                    <View style={styles.score}>
                      <Text style={styles.scoreText}>{l.score}</Text>
                    </View>
                  )}
                </Pressable>
              </Animated.View>
            ))}
          </ScrollView>
        </>
      )}
      <Button label="Probeer aan het rek" icon="wardrobe" onPress={() => hangOnRack([item], true)} disabled={!item.category} style={{ marginTop: space.sm }} />
      <Button label="Gekocht, hang in mijn kast" icon="check" variant="secondary" onPress={buy} loading={busy === "owned"} />
      {item.shop_url && <Button label="Bekijk in de winkel" icon="shop" variant="secondary" onPress={visit} />}
      <Button label="Toch niet" variant="danger" icon="delete" onPress={drop} loading={busy === "delete"} />
    </ScrollView>
  );
}

const LOOK = 142;
const styles = StyleSheet.create({
  verdict: { flexDirection: "row", alignItems: "center", gap: space.lg, marginTop: space.sm },
  bleed: { marginHorizontal: -PAGE, flexGrow: 0 },
  looks: { paddingHorizontal: PAGE, gap: space.md },
  look: { width: LOOK, height: LOOK * 1.32, borderRadius: radius.card, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
  score: { position: "absolute", left: 8, bottom: 8, minWidth: 34, height: 34, paddingHorizontal: 6, borderRadius: 17, backgroundColor: colors.thread, alignItems: "center", justifyContent: "center" },
  scoreText: { fontFamily: fonts.bodySemi, fontSize: 14, lineHeight: 19, color: colors.onInk },
  root: { flex: 1, backgroundColor: colors.bg },
  title: { flexDirection: "row", alignItems: "flex-end", gap: space.md, marginTop: space.sm },
});
