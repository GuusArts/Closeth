import { Stack, router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Alert, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { Cutout } from "@/components/Cutout";
import { dayLabel } from "@/lib/daily";
import { Button } from "@/components/Button";
import { Chip } from "@/components/Chip";
import { ChipRow } from "@/components/ChipRow";
import { ItemEditor, WarmthPicker, fieldsFrom, type ItemFields } from "@/components/ItemEditor";
import { ItemImage } from "@/components/ItemImage";
import { Screen } from "@/components/Screen";
import { StatusBadge } from "@/components/StatusBadge";
import { addPhotos, choosePhoto, classifyItem, errorMessage, MAX_PHOTOS, pickImages, type PickSource } from "@/lib/api";
import { PhotoStrip, photosOf } from "@/components/PhotoStrip";
import { useUserId } from "@/lib/auth";
import { useItem } from "@/lib/data";
import { forgetSignedUrl } from "@/lib/storage";
import { supabase } from "@/lib/supabase";
import {
  CATEGORY_SINGULAR,
  FORMALITY_LABELS,
  PATTERN_LABELS,
  SEASON_LABELS,
} from "@/lib/taxonomy";
import { colors, fonts, PAGE, radius, space, type } from "@/lib/theme";

export default function ItemDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const userId = useUserId();
  const { data: item, loading, reload } = useItem(id);
  const [editing, setEditing] = useState(false);
  const [original, setOriginal] = useState(false);
  const stage = useWindowDimensions().width - PAGE * 2;
  const [fields, setFields] = useState<ItemFields | null>(null);
  const [busy, setBusy] = useState<null | "save" | "classify" | "delete" | "photo">(null);

  if (loading && !item) return <ActivityIndicator style={{ marginTop: 80 }} color={colors.ink} />;
  if (!item) return <Text style={[type.body, { padding: space.xl }]}>Kledingstuk niet gevonden.</Text>;

  async function save() {
    setBusy("save");
    if (!fields) return;
    const { error } = await supabase.from("clothing_items").update(fields).eq("id", id);
    setBusy(null);
    if (error) return Alert.alert("Opslaan mislukt", error.message);
    setEditing(false);
    reload();
  }

  async function reclassify() {
    setBusy("classify");
    try {
      await classifyItem(id);
    } catch (err) {
      Alert.alert("Analyseren mislukt", errorMessage(err));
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
            await supabase.storage.from("wardrobe").remove(
              [...new Set([item.image_path, item.cutout_path, ...photosOf(item).flatMap((p) => [p.path, p.cutout_path])])].filter((p): p is string => Boolean(p)),
            );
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
            <Pressable accessibilityRole="button" onPress={() => {
                if (editing) save();
                else {
                  setFields(fieldsFrom(item));
                  setEditing(true);
                }
              }} hitSlop={10}>
              <Text style={styles.headerAction}>{editing ? "Gereed" : "Bewerk"}</Text>
            </Pressable>
          ),
        }}
      />
      {item.cutout_path && !original ? (
        <View style={[styles.image, styles.stage]} accessible accessibilityRole="image" accessibilityLabel={item.name ?? "Kledingstuk"}>
          <Cutout item={item} width={stage - 48} height={(stage * 4) / 3 - 48} />
        </View>
      ) : (
        <ItemImage path={item.image_path} color={item.primary_color} style={styles.image} accessibilityLabel={item.name ?? "Kledingstuk"} />
      )}
      {item.cutout_path && (
        <Pressable accessibilityRole="button" hitSlop={12} onPress={() => setOriginal(!original)} style={styles.flip}>
          <Text style={styles.flipText}>{original ? "toon uitgeknipt en gestreken" : "toon de gewone foto"}</Text>
        </Pressable>
      )}
      <View style={{ marginTop: space.md, gap: space.sm }}>
        <PhotoStrip
          item={item}
          disabled={busy !== null}
          onAdd={askPhoto}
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

      {editing && fields ? (
        <View style={{ marginTop: space.xl }}>
          <ItemEditor value={fields} onChange={setFields} />
          <Button label="Opslaan" onPress={save} loading={busy === "save"} size="lg" style={{ marginTop: space.xl }} />
        </View>
      ) : (
        <>
          <View style={styles.titleBlock}>
            <Text style={[type.display, { flexShrink: 1 }]}>{item.name ?? "Kledingstuk"}</Text>
            <StatusBadge status={item.ai_status} />
          </View>
          {item.ai_status === "failed" && item.ai_error && (
            <Text style={[type.small, { color: colors.danger }]}>{item.ai_error}</Text>
          )}

          <View style={styles.card}>
            <Row label="Categorie" value={item.category ? CATEGORY_SINGULAR[item.category] : undefined} />
            <Row label="Type" value={item.subcategory ?? undefined} />
            <Row label="Formaliteit" value={item.formality ? FORMALITY_LABELS[item.formality] : undefined} />
            <Row label="Patroon" value={item.pattern ? PATTERN_LABELS[item.pattern] ?? item.pattern : undefined} />
            <Row label="Merk" value={item.brand ?? undefined} />
            {item.owned !== false && (
              <Row label="Gedragen" value={item.last_worn ? `${item.times_worn}×, laatst ${dayLabel(item.last_worn)}` : "nog niet genoteerd"} />
            )}
            <View style={styles.row}>
              <Text style={type.small}>Warmte</Text>
              <WarmthPicker value={item.warmth} />
            </View>
          </View>

          <TagBlock title="Seizoen" values={item.seasons.map((s) => SEASON_LABELS[s])} />
          <TagBlock title="Materiaal" values={item.materials} />
          <TagBlock title="Kleuren" values={item.colors} />
          {item.style_tags.length > 0 && <TagBlock title="Stijl" values={item.style_tags} />}

          <View style={styles.actions}>
            <Button
              label="Genereer outfits met dit stuk"
              icon="generate"
              size="lg"
              onPress={() => router.push({ pathname: "/outfit/generate", params: { anchor: id } })}
            />
            <Button
              label="Opnieuw analyseren"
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

function Row({ label, value }: { label: string; value?: string }) {
  return (
    <View style={styles.row}>
      <Text style={type.small}>{label}</Text>
      <Text style={type.bodyMedium}>{value ?? "—"}</Text>
    </View>
  );
}

function TagBlock({ title, values }: { title: string; values: string[] }) {
  return (
    <View style={{ gap: space.sm, marginTop: space.lg }}>
      <Text style={type.label}>{title}</Text>
      {values.length ? (
        <ChipRow wrap>
          {values.map((v) => (
            <Chip key={v} label={v} />
          ))}
        </ChipRow>
      ) : (
        <Text style={type.small}>—</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  image: { width: "100%", aspectRatio: 3 / 4, borderRadius: radius.hero, marginTop: space.sm },
  stage: { backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" },
  flip: { alignSelf: "center", marginTop: space.md },
  flipText: { ...type.eyebrow, color: colors.ink, textDecorationLine: "underline" },
  titleBlock: { flexDirection: "row", alignItems: "center", gap: space.md, flexWrap: "wrap", marginTop: space.xl, marginBottom: space.sm },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    paddingHorizontal: space.lg,
    marginTop: space.lg,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    minHeight: 48,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  actions: { gap: space.md, marginTop: space.xxl },
  headerAction: { marginRight: Platform.OS === "web" ? 16 : 0, fontFamily: fonts.bodySemi, fontSize: 15, color: colors.ink, textDecorationLine: "underline" },
});
