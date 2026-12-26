import { Stack, router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { ItemStage } from "@/components/ItemStage";
import { Alert } from "@/lib/alert";
import { dayLabel, setWash } from "@/lib/daily";
import { Button } from "@/components/Button";
import { ItemEditor, fieldsFrom, type ItemFields } from "@/components/ItemEditor";
import { OutfitCard } from "@/components/OutfitCard";
import { Screen } from "@/components/Screen";
import { SectionHeader } from "@/components/SectionHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { WashLabel } from "@/components/WashLabel";
import { addPhotos, choosePhoto, classifyItem, errorMessage, filesOfItem, ironItem, MAX_PHOTOS, pickImages, type PickSource, turnItem } from "@/lib/api";
import { PhotoFinder } from "@/components/PhotoFinder";
import { PhotoStrip, photosOf } from "@/components/PhotoStrip";
import { useUserId } from "@/lib/auth";
import { wardrobeChanged } from "@/lib/changes";
import { useItem, useOutfitsWith } from "@/lib/data";
import { click, done } from "@/lib/feel";
import { fabricOf } from "@/lib/fabric";
import { hangOnRack } from "@/lib/rack-request";
import { forgetSignedUrl } from "@/lib/storage";
import { supabase } from "@/lib/supabase";
import { FORMALITY_LABELS, type Season } from "@/lib/taxonomy";
import { colors, fonts, PAGE, space, type } from "@/lib/theme";

/** Zijn de woorden waar de stof uit volgt hetzelfde gebleven? */
const sameWords = (a: ItemFields, b: ItemFields | null) => Boolean(b) && (["category", "subcategory", "name", "materials"] as const).every((k) => JSON.stringify(a[k]) === JSON.stringify(b![k]));

export default function ItemDetail() {
  const { id, unsure, zoek } = useLocalSearchParams<{ id: string; unsure?: string; zoek?: string }>();
  const userId = useUserId();
  const { data: item, loading, reload } = useItem(id);
  const { data: outfits } = useOutfitsWith(id);
  const [editing, setEditing] = useState(false);
  const stage = useWindowDimensions().width - PAGE * 2;
  const [fields, setFields] = useState<ItemFields | null>(null);
  const [busy, setBusy] = useState<null | "save" | "classify" | "delete" | "photo" | "turn" | "wash">(null);
  const [finding, setFinding] = useState(Boolean(zoek));

  if (loading && !item) return <ActivityIndicator style={{ marginTop: 80 }} color={colors.ink} />;
  if (!item) return <Text style={[type.body, { padding: space.xl }]}>Kledingstuk niet gevonden.</Text>;

  async function save() {
    if (!fields) return;
    setBusy("save");
    // Zelf ingevuld is ook herkend.
    // Ander materiaal of een ander soort stuk is een andere stof, tenzij je die zelf koos.
    const next = fields.fabric_by_hand ? fields : { ...fields, fabric: sameWords(fields, item) ? fields.fabric : fabricOf(fields) };
    const { error } = await supabase.from("clothing_items").update({ ...next, ...(fields.category && { ai_status: "done", ai_error: null }) }).eq("id", id);
    if (error) {
      setBusy(null);
      return Alert.alert("Opslaan mislukt", error.message);
    }
    // Leer strijk je anders dan een T-shirt: dan gaat hij nog een keer onder het strijkijzer.
    if ((next.fabric ?? null) !== (item?.fabric ?? null)) await ironItem(id).catch((err) => Alert.alert("Strijken mislukt", errorMessage(err)));
    setBusy(null);
    setEditing(false);
    router.setParams({ unsure: undefined });
    wardrobeChanged();
  }

  async function setSeasons(seasons: Season[]) {
    const { error } = await supabase.from("clothing_items").update({ seasons }).eq("id", id);
    if (error) Alert.alert("Opslaan mislukt", error.message);
    wardrobeChanged();
  }

  function edit() {
    if (!item) return;
    setFields(fieldsFrom(item));
    setEditing(true);
  }

  async function wash() {
    if (!item) return;
    setBusy("wash");
    try {
      await setWash([id], !item.in_wash);
      await reload();
      done();
    } catch (err) {
      Alert.alert("Opslaan mislukt", errorMessage(err));
    }
    setBusy(null);
  }

  async function reclassify() {
    setBusy("classify");
    try {
      await classifyItem(id);
    } catch (err) {
      Alert.alert("Herkennen mislukt", errorMessage(err));
    }
    setBusy(null);
    reload();
  }

  async function turn() {
    click();
    setBusy("turn");
    try {
      await turnItem(id);
    } catch (err) {
      Alert.alert("Draaien mislukt", errorMessage(err));
    }
    setBusy(null);
    reload();
  }

  /** Extra foto: de kenmerken die je hebt ingevuld blijven staan. */
  async function addPhoto(source: PickSource) {
    if (!item) return;
    try {
      const uris = await pickImages(source, MAX_PHOTOS - photosOf(item).length);
      if (!uris.length) return;
      setBusy("photo");
      await addPhotos(userId, item, uris, { keepFields: true });
    } catch (err) {
      Alert.alert("Foto toevoegen mislukt", errorMessage(err));
    }
    setBusy(null);
    reload();
  }

  function askPhoto() {
    Alert.alert("Nog een foto", "Een andere ondergrond geeft vaak een mooiere uitsnede.", [
      { text: "Camera", onPress: () => addPhoto("camera") },
      { text: "Galerij", onPress: () => addPhoto("library") },
      { text: "Annuleren", style: "cancel" },
    ]);
  }

  function confirmDelete() {
    Alert.alert("Verwijderen?", "Dit kledingstuk verdwijnt ook uit je outfits.", [
      { text: "Annuleren", style: "cancel" },
      {
        text: "Verwijderen",
        style: "destructive",
        onPress: async () => {
          if (!item) return;
          setBusy("delete");
          const { error } = await supabase.from("clothing_items").delete().eq("id", id);
          if (error) {
            setBusy(null);
            return Alert.alert("Verwijderen mislukt", error.message);
          }
          if (item.image_path) {
            await supabase.storage.from("wardrobe").remove(filesOfItem(item));
            forgetSignedUrl("wardrobe", item.image_path);
          }
          router.back();
        },
      },
    ]);
  }

  return (
    <Screen edges={["bottom"]}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable accessibilityRole="button" onPress={editing ? save : edit} hitSlop={10}>
              <Text style={styles.headerAction}>{editing ? "Gereed" : "Bewerk"}</Text>
            </Pressable>
          ),
        }}
      />
      <ItemStage key={`${item.id}${item.cutout_path}`} item={item} width={stage} onTurn={busy && busy !== "turn" ? undefined : turn} turning={busy === "turn"} />
      <View style={{ marginTop: space.md, gap: space.sm }}>
        <PhotoStrip
          item={item}
          disabled={busy !== null}
          onAdd={askPhoto}
          onSearch={() => setFinding(true)}
          onChoose={async (p) => {
            try {
              await choosePhoto(id, p);
            } catch (err) {
              Alert.alert("Kiezen mislukt", errorMessage(err));
            }
            reload();
          }}
        />
        {busy === "photo" && <Text style={type.small}>Foto uitknippen, strijken en vergelijken…</Text>}
      </View>
      <PhotoFinder
        item={item}
        open={finding}
        onClose={() => setFinding(false)}
        onTaken={() => {
          setFinding(false);
          reload();
          wardrobeChanged();
        }}
      />

      {editing && fields ? (
        <View style={{ marginTop: space.xl }}>
          <ItemEditor value={fields} onChange={setFields} />
          <Button label="Opslaan" onPress={save} loading={busy === "save"} style={{ marginTop: space.xl }} />
        </View>
      ) : (
        <>
          {item.category && (
            <View style={styles.main}>
              <Button label="Kies hier een outfit bij" icon="wardrobe" onPress={() => hangOnRack([item], true)} />
              {item.owned !== false && <Button label={item.in_wash ? "Weer schoon" : "In de was"} icon={item.in_wash ? "check" : "wash"} variant="secondary" onPress={wash} loading={busy === "wash"} />}
              {item.in_wash && <Text style={[type.small, { textAlign: "center" }]}>Zit in de was en komt nu niet in een voorstel</Text>}
            </View>
          )}
          <View style={{ marginTop: space.xl, marginBottom: item.ai_status === "done" ? 0 : space.md, gap: space.sm }}>
            <StatusBadge status={item.ai_status} />
            {item.ai_status === "failed" && item.ai_error && <Text style={[type.small, { color: colors.danger }]}>{item.ai_error}</Text>}
          </View>
          <WashLabel item={item} unsure={unsure?.split(",")} onEdit={edit} onSeasons={setSeasons} />
          <View style={styles.facts}>
            {item.formality && <Text style={type.small}>{FORMALITY_LABELS[item.formality]}</Text>}
            <Text style={type.small}>{item.last_worn ? `${item.times_worn}× gedragen, laatst ${dayLabel(item.last_worn)}` : "Nog niet gedragen"}</Text>
          </View>

          {outfits.length > 0 && (
            <>
              <SectionHeader title={outfits.length === 1 ? "Outfit met dit stuk" : "Outfits met dit stuk"} />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -PAGE }} contentContainerStyle={{ paddingHorizontal: PAGE, gap: space.md }}>
                {outfits.map((o) => (
                  <OutfitCard key={o.id} outfit={o} width={148} />
                ))}
              </ScrollView>
            </>
          )}

          <View style={styles.actions}>
            <Button
              label="Opnieuw herkennen"
              icon="reanalyse"
              variant="secondary"
              onPress={reclassify}
              loading={busy === "classify"}
            />
            <Button label="Verwijderen" icon="delete" variant="danger" onPress={confirmDelete} loading={busy === "delete"} />
          </View>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  facts: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: space.sm, paddingTop: space.md },
  main: { gap: space.sm, marginTop: space.lg },
  actions: { gap: space.md, marginTop: space.xxl },
  headerAction: { marginRight: Platform.OS === "web" ? PAGE : 0, fontFamily: fonts.bodySemi, fontSize: 15, color: colors.ink, textDecorationLine: "underline" },
});
