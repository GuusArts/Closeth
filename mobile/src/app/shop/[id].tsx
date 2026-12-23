import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Alert, Platform, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Linking from "expo-linking";
import { Button } from "@/components/Button";
import { IconButton } from "@/components/IconButton";
import { ItemStage } from "@/components/ItemStage";
import { StatusBadge } from "@/components/StatusBadge";
import { errorMessage, formatPrice, markOwned, removeSuggestion } from "@/lib/api";
import { wardrobeChanged } from "@/lib/changes";
import { useItem } from "@/lib/data";
import { done } from "@/lib/feel";
import { hangOnRack } from "@/lib/rack-request";
import { colors, PAGE, space, type } from "@/lib/theme";

/** Een stuk uit de winkel dat je op proef hebt: hang het aan het rek tussen je eigen kleren. */
export default function ShopItem() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: item, loading } = useItem(id);
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState<"owned" | "delete" | null>(null);

  if (loading && !item) return <ActivityIndicator style={{ marginTop: 80 }} color={colors.ink} />;
  if (!item) return <Text style={[type.body, { padding: space.xl }]}>Dit stuk is er niet meer.</Text>;
  const price = formatPrice(item);

  async function buy() {
    if (!item) return;
    setBusy("owned");
    try {
      await markOwned(item.id);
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
      wardrobeChanged();
      router.back();
    } catch (err) {
      Alert.alert("Weghalen mislukt", errorMessage(err));
      setBusy(null);
    }
  }

  const visit = () => (Platform.OS === "web" ? Linking.openURL(item.shop_url!) : router.push({ pathname: "/shop/browse", params: { url: item.shop_url! } }));
  return (
    <ScrollView style={styles.root} contentContainerStyle={{ paddingHorizontal: PAGE, paddingTop: insets.top + space.sm, paddingBottom: insets.bottom + space.xxxl, gap: space.md }}>
      <View>
        <ItemStage key={`${item.id}${item.cutout_path}`} item={item} width={width - PAGE * 2} />
        <IconButton icon="back" accessibilityLabel="Terug" onPress={() => router.back()} style={{ position: "absolute", left: space.md, top: space.xl + space.sm }} />
      </View>
      <View style={styles.title}>
        <Text style={[type.display, { flex: 1 }]} accessibilityRole="header">
          {item.name ?? "Kledingstuk"}
        </Text>
        {price && <Text style={type.h2}>{price}</Text>}
      </View>
      <Text style={type.small}>{[item.shop_title, item.shop_source].filter(Boolean).join(", bij ")}</Text>
      <StatusBadge status={item.ai_status} />
      {item.reasoning && <Text style={type.body}>{item.reasoning}</Text>}
      <Button label="Probeer aan het rek" icon="wardrobe" onPress={() => hangOnRack([item], true)} disabled={!item.category} style={{ marginTop: space.sm }} />
      <Button label="Gekocht, hang in mijn kast" icon="check" variant="secondary" onPress={buy} loading={busy === "owned"} />
      {item.shop_url && <Button label="Bekijk in de winkel" icon="shop" variant="secondary" onPress={visit} />}
      <Button label="Toch niet" variant="danger" icon="delete" onPress={drop} loading={busy === "delete"} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  title: { flexDirection: "row", alignItems: "flex-end", gap: space.md, marginTop: space.sm },
});
