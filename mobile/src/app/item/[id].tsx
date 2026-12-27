import { Stack, router, useLocalSearchParams } from "expo-router";
import { useRef, useState } from "react";
import { ActivityIndicator, Platform, Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { ItemStage } from "@/components/ItemStage";
import { Alert } from "@/lib/alert";
import { dayLabel, setWash } from "@/lib/daily";
import { Button } from "@/components/Button";
import { Cutout } from "@/components/Cutout";
import { ItemEditor, fieldsFrom, type ItemFields } from "@/components/ItemEditor";
import { OutfitCard } from "@/components/OutfitCard";
import { Screen } from "@/components/Screen";
import { SectionHeader } from "@/components/SectionHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { PieceChoice } from "@/components/PieceChoice";
import { Sheet } from "@/components/Sheet";
import { WashLabel } from "@/components/WashLabel";
import { WipeSheet } from "@/components/WipeSheet";
import { Icon, type IconName } from "@/components/Icon";
import { IconButton } from "@/components/IconButton";
import { addPhotos, choosePhoto, classifyItem, errorMessage, filesOfItem, ironItem, MAX_PHOTOS, pickImages, type PickSource, turnItem } from "@/lib/api";
import { PhotoFinder } from "@/components/PhotoFinder";
import { PhotoStrip, photosOf } from "@/components/PhotoStrip";
import { useUserId } from "@/lib/auth";
import { wardrobeChanged } from "@/lib/changes";
import { useItem, useOutfitsWith } from "@/lib/data";
import { click, done } from "@/lib/feel";
import { fabricOf } from "@/lib/fabric";
import { plainName } from "@/lib/names";
import { hangOnRack } from "@/lib/rack-request";
import { forgetSignedUrl } from "@/lib/storage";
import { supabase } from "@/lib/supabase";
import { colors, fonts, PAGE, radius, space, type } from "@/lib/theme";

/** Zijn de woorden waar de stof uit volgt hetzelfde gebleven? */
const sameWords = (a: ItemFields, b: ItemFields | null) => Boolean(b) && (["category", "subcategory", "name", "materials"] as const).every((k) => JSON.stringify(a[k]) === JSON.stringify(b![k]));

export default function ItemDetail() {
  const { id, unsure, zoek } = useLocalSearchParams<{ id: string; unsure?: string; zoek?: string }>();
  const userId = useUserId();
  const { data: item, loading, reload } = useItem(id);
  const { data: outfits } = useOutfitsWith(id);
  /** De regel die openklapt bij het wijzigen; leeg is allemaal dicht, null is niet aan het wijzigen. */
  const [editing, setEditing] = useState<string | null>(null);
  const stage = useWindowDimensions().width - PAGE * 2;
  const [fields, setFields] = useState<ItemFields | null>(null);
  const [busy, setBusy] = useState<null | "save" | "classify" | "delete" | "photo" | "turn" | "wash" | "piece">(null);
  const [fixing, setFixing] = useState(false);
  const [finding, setFinding] = useState(Boolean(zoek));
  const [wiping, setWiping] = useState(false);
  const scroller = useRef<ScrollViewInstance>(null);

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
    setEditing(null);
    router.setParams({ unsure: undefined });
    wardrobeChanged();
  }

  function edit(row = "") {
    if (!item) return;
    setFields(fieldsFrom(item));
    setEditing(row);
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

  /** Naar boven, want daar zie je je foto veranderen. Pas als de lade dicht is: die springt op het web eerst terug naar zijn knop. */
  const up = () => setTimeout(() => scroller.current?.scrollTo({ y: 0, animated: true }), 420);

  /** Eerst de lade dicht: er kan maar een tegelijk open. */
  function fix(what: () => void) {
    setFixing(false);
    up();
    setTimeout(what, 260);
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
    <Screen edges={["bottom"]} scroller={scroller}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable accessibilityRole="button" onPress={editing !== null ? save : () => edit()} hitSlop={10}>
              <Text style={styles.headerAction}>{editing !== null ? "Gereed" : "Bewerk"}</Text>
            </Pressable>
          ),
        }}
      />
      {editing === null && <ItemStage key={`${item.id}${item.cutout_path}`} item={item} width={stage} busy={busy === "turn" || busy === "photo" || busy === "piece" || busy === "classify"} />}
      <Sheet open={fixing} onClose={() => setFixing(false)}>
        <Text style={type.h2} accessibilityRole="header">
          Foto verbeteren
        </Text>
        {photosOf(item).length > 1 && (
          <PhotoStrip
            item={item}
            disabled={busy !== null}
            onChoose={async (p) => {
              setFixing(false);
              up();
              try {
                await choosePhoto(id, p);
              } catch (err) {
                Alert.alert("Kiezen mislukt", errorMessage(err));
              }
              reload();
            }}
          />
        )}
        <PieceChoice
          again
          item={item}
          disabled={busy !== null}
          onBusy={(on) => {
            if (on) {
              setFixing(false);
              up();
            }
            setBusy(on ? "piece" : null);
          }}
          onTaken={reload}
        />
        <View>
          {item.cutout_path && <Fix icon="wipe" label="Veeg iets weg" onPress={() => fix(() => setWiping(true))} />}
          <Fix icon="search" label="Zoek een mooiere foto" onPress={() => fix(() => setFinding(true))} />
          <Fix icon="camera" label="Maak nog een foto" onPress={() => fix(askPhoto)} />
          {item.cutout_path && <Fix icon="turn" label="Draai een kwartslag" onPress={() => fix(turn)} />}
          <Fix icon="reanalyse" label="Bekijk hem opnieuw" onPress={() => fix(reclassify)} />
        </View>
      </Sheet>
      <WipeSheet
        item={item}
        open={wiping}
        onClose={() => setWiping(false)}
        onWiped={() => {
          setWiping(false);
          up();
          reload();
          wardrobeChanged();
        }}
      />
      <PhotoFinder
        item={item}
        open={finding}
        onClose={() => setFinding(false)}
        onTaken={() => {
          setFinding(false);
          up();
          reload();
          wardrobeChanged();
        }}
      />

      {editing !== null && fields ? (
        <View style={{ marginTop: space.sm }}>
          <View style={styles.small}>
            <Cutout item={item} width={88} height={100} />
          </View>
          <ItemEditor value={fields} onChange={setFields} start={editing} />
          <Button label="Opslaan" onPress={save} loading={busy === "save"} style={{ marginTop: space.xl }} />
        </View>
      ) : (
        <View style={{ gap: space.lg, marginTop: space.lg }}>
          <PieceChoice item={item} disabled={busy !== null} onBusy={(on) => setBusy(on ? "piece" : null)} onTaken={reload} />
          <View style={{ gap: 2 }}>
            <Text style={type.display} accessibilityRole="header">
              {item.category || item.name ? plainName(item) : "Wat is dit?"}
            </Text>
            <Text style={type.small}>
              {[item.name && item.name !== plainName(item) && item.name, item.in_wash ? "In de was" : item.last_worn ? `${item.times_worn}× gedragen, laatst ${dayLabel(item.last_worn)}` : "Nog niet gedragen"].filter(Boolean).join(" · ")}
            </Text>
          </View>
          {item.ai_status !== "done" && (
            <View style={{ gap: space.sm }}>
              <StatusBadge status={item.ai_status} />
              {item.ai_status === "failed" && item.ai_error && <Text style={[type.small, { color: colors.danger }]}>{item.ai_error}</Text>}
            </View>
          )}
          {item.category && (
            <View style={styles.main}>
              <Button label="Kies hier een outfit bij" onPress={() => hangOnRack([item], true)} style={{ flex: 1 }} />
              {item.owned !== false && (busy === "wash" ? <ActivityIndicator color={colors.ink} style={{ width: 52 }} /> : <IconButton icon={item.in_wash ? "check" : "wash"} accessibilityLabel={item.in_wash ? "Weer schoon" : "In de was"} onPress={wash} size={52} />)}
            </View>
          )}
          <WashLabel item={item} unsure={unsure?.split(",")} onEdit={edit} />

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
            <Button label="Foto verbeteren" variant="ghost" onPress={() => setFixing(true)} disabled={busy !== null} />
            <Button label="Verwijderen" variant="danger" onPress={confirmDelete} loading={busy === "delete"} />
          </View>
        </View>
      )}
    </Screen>
  );
}

function Fix({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.fix, pressed && { opacity: 0.5 }]}>
      <Icon name={icon} size={22} color={colors.ink} weight="regular" />
      <Text style={type.bodyMedium}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  small: { alignSelf: "center", width: 112, height: 124, marginBottom: space.lg, borderRadius: radius.card, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
  main: { flexDirection: "row", alignItems: "center", gap: space.sm },
  actions: { flexDirection: "row", justifyContent: "space-between", marginTop: space.md, marginHorizontal: -space.xl },
  fix: { minHeight: 54, flexDirection: "row", alignItems: "center", gap: space.md, borderBottomWidth: 1, borderColor: colors.line },
  headerAction: { marginRight: Platform.OS === "web" ? PAGE : 0, fontFamily: fonts.bodySemi, fontSize: 15, color: colors.ink, textDecorationLine: "underline" },
});
