import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "@/components/Button";
import { FitCard } from "@/components/FitCard";
import { IconButton } from "@/components/IconButton";
import { OutfitRack } from "@/components/OutfitRack";
import { VerdictRow } from "@/components/VerdictRow";
import { Alert } from "@/lib/alert";
import { errorMessage } from "@/lib/api";
import { localDay, unwear, wear } from "@/lib/daily";
import { useOutfit, useTaste } from "@/lib/data";
import { deleteOutfit, setFavorite } from "@/lib/outfits";
import { hangOnRack } from "@/lib/rack-request";
import { plainName } from "@/lib/names";
import { colors, PAGE, space, type } from "@/lib/theme";
import { outfitItems } from "@/lib/types";

export default function OutfitDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: outfit, loading, reload } = useOutfit(id);
  const { data: taste, reload: reloadTaste } = useTaste();
  const [noting, setNoting] = useState(false);
  const insets = useSafeAreaInsets();

  if (loading && !outfit) return <ActivityIndicator style={{ marginTop: 80 }} color={colors.ink} />;
  if (!outfit) return <Text style={[type.body, { padding: space.xl }]}>Outfit niet gevonden.</Text>;

  const items = outfitItems(outfit);
  // Een stuk uit de winkel kun je nog niet dragen.
  const wearable = items.filter((i) => i.owned !== false);
  const washing = items.filter((i) => i.in_wash);
  const today = wearable.length > 0 && wearable.every((i) => i.last_worn === localDay());

  async function noteWear() {
    setNoting(true);
    try {
      const ids = wearable.map((i) => i.id);
      await (today ? unwear(ids) : wear(ids, id));
      await reload();
    } catch (err) {
      Alert.alert("Noteren mislukt", errorMessage(err));
    } finally {
      setNoting(false);
    }
  }

  function confirmDelete() {
    Alert.alert("Outfit verwijderen?", "Je kledingstukken blijven gewoon in je kast.", [
      { text: "Annuleren", style: "cancel" },
      {
        text: "Verwijderen",
        style: "destructive",
        onPress: async () => {
          await deleteOutfit(id);
          router.back();
        },
      },
    ]);
  }

  return (
    <ScrollView style={styles.root} contentContainerStyle={{ paddingBottom: insets.bottom + space.xxxl }}>
      <View style={[styles.bar, { paddingTop: insets.top + space.sm }]}>
        <IconButton icon="back" accessibilityLabel="Terug" onPress={() => router.back()} />
        <View style={{ flexDirection: "row", gap: space.sm }}>
          {items.some((i) => i.cutout_path) && <IconButton icon="3D" accessibilityLabel="Bekijk deze outfit in 3D" onPress={() => router.push({ pathname: "/rondom", params: { ids: items.map((i) => i.id).join(), loved: outfit.is_favorite ? "1" : undefined } })} />}
          <IconButton
            icon="favorite"
            weight={outfit.is_favorite ? "fill" : "regular"}
            color={outfit.is_favorite ? colors.thread : colors.ink}
            accessibilityLabel={outfit.is_favorite ? "Verwijder uit favorieten" : "Markeer als favoriet"}
            onPress={async () => {
              await setFavorite(id, !outfit.is_favorite);
              reload();
            }}
          />
        </View>
      </View>
      <View style={styles.titleBlock}>
        <Text style={type.display} accessibilityRole="header">
          {outfit.name}
        </Text>
        {(outfit.occasion || outfit.season) && <Text style={type.small}>{[outfit.occasion, outfit.season].filter(Boolean).join(", ")}</Text>}
      </View>
      <OutfitRack items={items} outfitId={id} />

      <View style={styles.body}>
        <View style={styles.actions}>
          {wearable.length === items.length && <Button label={today ? "Heb je aan" : "Dit doe ik aan"} icon={today ? "check" : undefined} variant={today ? "secondary" : "primary"} onPress={noteWear} loading={noting} />}
          <View style={styles.pair}>
            <Button label="Aan het rek" icon="wardrobe" variant="secondary" style={styles.half} onPress={() => hangOnRack(items)} />
            <Button label="Pas op foto" icon="tryon" variant="secondary" style={styles.half} onPress={() => router.push({ pathname: "/tryon/[outfitId]", params: { outfitId: id } })} />
          </View>
          {washing.length > 0 && <Text style={[type.small, { textAlign: "center" }]}>{washing.map((i) => plainName(i)).join(" en ")} {washing.length > 1 ? "zitten" : "zit"} nog in de was</Text>}
        </View>
        {outfit.reasoning && <Text style={type.body}>{outfit.reasoning}</Text>}
        <FitCard items={items} outfitId={id} />
        <VerdictRow items={items} taste={taste} onChange={reloadTaste} />

        <View style={styles.actions}>
          <Button label="Outfit verwijderen" variant="danger" onPress={confirmDelete} />
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  bar: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: PAGE },
  titleBlock: { gap: 2, paddingHorizontal: PAGE, paddingTop: space.lg, paddingBottom: space.lg },
  body: { paddingHorizontal: PAGE, paddingTop: space.xl, gap: space.xl },
  actions: { gap: space.sm },
  pair: { flexDirection: "row", gap: space.sm },
  half: { flex: 1, paddingHorizontal: space.sm },
});
