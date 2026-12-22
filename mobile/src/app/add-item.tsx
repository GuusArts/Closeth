import { Image } from "expo-image";
import { router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useState, type ReactNode } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "@/components/Button";
import { Cutout } from "@/components/Cutout";
import { Hanger } from "@/components/Hanger";
import { Icon } from "@/components/Icon";
import { ItemEditor, fieldsFrom, type ItemFields } from "@/components/ItemEditor";
import { addPhotos, classifyItem, errorMessage, GOOD_CUTOUT, MAX_PHOTOS, pickImages, uploadImage, type PickSource, type UncertainField } from "@/lib/api";
import { PhotoStrip, photosOf } from "@/components/PhotoStrip";
import { useUserId } from "@/lib/auth";
import { SEASON_ICONS } from "@/lib/icons";
import { supabase } from "@/lib/supabase";
import { CATEGORY_SINGULAR, PATTERN_LABELS, SEASONS, SEASON_LABELS, type Season } from "@/lib/taxonomy";
import { colors, fonts, PAGE, space, type } from "@/lib/theme";
import type { ClothingItem } from "@/lib/types";

type Step =
  | { kind: "pick" }
  | { kind: "collect"; uris: string[] }
  | { kind: "working"; uris: string[]; label: string }
  | { kind: "review"; uris: string[]; item: ClothingItem; fields: ItemFields; aiFailed?: string; uncertain: UncertainField[] };

/** Wat de volgende foto het meest toevoegt. Een andere ondergrond helpt het uitknippen, een andere hoek het herkennen. */
const NEXT_TIP = [
  "Nog een foto op een andere ondergrond, zoals de vloer. De mooiste wint.",
  "Nu van iets verder weg, zodat alles vrij in beeld ligt.",
  "Hang het eens op, of fotografeer de achterkant.",
  "Dit is de laatste die erbij kan.",
];

export default function AddItem() {
  const userId = useUserId();
  const [step, setStep] = useState<Step>({ kind: "pick" });
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const { width } = useWindowDimensions();

  async function choose(source: PickSource, max: number): Promise<string[]> {
    try {
      return await pickImages(source, max);
    } catch (err) {
      Alert.alert("Foto kiezen", errorMessage(err));
      return [];
    }
  }

  async function collect(source: PickSource) {
    const before = step.kind === "collect" ? step.uris : [];
    const added = await choose(source, MAX_PHOTOS - before.length);
    if (added.length) setStep({ kind: "collect", uris: [...before, ...added] });
  }

  const progress = (uris: string[]) => (left: number) =>
    setStep({ kind: "working", uris, label: `Nog ${left} ${left === 1 ? "foto" : "foto's"} bekijken…` });

  async function process(uris: string[]) {
    try {
      setStep({ kind: "working", uris, label: uris.length > 1 ? "Foto's uploaden…" : "Foto uploaden…" });
      const paths = await Promise.all(uris.map((uri) => uploadImage({ uri, bucket: "wardrobe", folder: userId, maxWidth: 1280 })));
      const { data: row, error } = await supabase
        .from("clothing_items")
        .insert({ user_id: userId, image_path: paths[0], photos: paths.map((path) => ({ path })) })
        .select()
        .single();
      if (error) throw error;
      const item = row as ClothingItem;

      setStep({ kind: "working", uris, label: "Uitknippen, strijken en label maken…" });
      try {
        const res = await classifyItem(item.id, { onProgress: progress(uris) });
        if (res.ok && res.item) {
          setStep({ kind: "review", uris, item: res.item, fields: fieldsFrom(res.item), uncertain: res.uncertain ?? [] });
        } else {
          setStep({ kind: "review", uris, item, fields: fieldsFrom(item), aiFailed: "Geen kledingstuk herkend. Vul de kenmerken zelf in.", uncertain: [] });
        }
      } catch (err) {
        setStep({ kind: "review", uris, item, fields: fieldsFrom(item), aiFailed: errorMessage(err), uncertain: [] });
      }
    } catch (err) {
      Alert.alert("Toevoegen mislukt", errorMessage(err));
      setStep({ kind: "collect", uris });
    }
  }

  /** Extra foto terwijl het label al klaar is. Zelf ingevulde kenmerken blijven staan. */
  async function addMore(source: PickSource) {
    if (step.kind !== "review") return;
    const added = await choose(source, MAX_PHOTOS - photosOf(step.item).length);
    if (!added.length) return;
    const uris = [...step.uris, ...added];
    setStep({ kind: "working", uris, label: "Extra foto bekijken…" });
    try {
      const res = await addPhotos(userId, step.item, added, { keepFields: editing, onProgress: progress(uris) });
      if (res.ok && res.item) {
        setStep({
          ...step,
          uris,
          item: res.item,
          aiFailed: undefined,
          ...(editing ? {} : { fields: fieldsFrom(res.item), uncertain: res.uncertain ?? [] }),
        });
      } else setStep(step);
    } catch (err) {
      Alert.alert("Foto toevoegen mislukt", errorMessage(err));
      setStep(step);
    }
  }

  function askMore() {
    Alert.alert("Nog een foto", "Een andere ondergrond geeft vaak een mooiere uitsnede.", [
      { text: "Camera", onPress: () => addMore("camera") },
      { text: "Galerij", onPress: () => addMore("library") },
      { text: "Annuleren", style: "cancel" },
    ]);
  }

  async function save() {
    if (step.kind !== "review") return;
    setSaving(true);
    const { error } = await supabase
      .from("clothing_items")
      .update({
        ...step.fields,
        image_path: step.item.image_path,
        cutout_path: step.item.cutout_path ?? null,
        cutout_ratio: step.item.cutout_ratio ?? null,
        ai_status: "done", ai_error: null })
      .eq("id", step.item.id);
    setSaving(false);
    if (error) Alert.alert("Opslaan mislukt", error.message);
    else router.back();
  }

  if (step.kind === "pick") {
    return (
      <Paper onClose={() => router.back()}>
        <View style={styles.bareHanger}>
          <Hanger width={250} />
        </View>
        <View style={styles.start}>
          <Text style={[type.title, { color: colors.onInk }]}>Wat hang je op?</Text>
          <Text style={[type.body, styles.onPlum]}>
            Leg het plat op een rustige ondergrond. Maak er gerust een paar: Closeth gebruikt ze allemaal om het te herkennen en hangt de mooiste op.
          </Text>
          <Button label="Maak een foto" icon="camera" variant="secondary" onPress={() => collect("camera")} size="lg" />
          <Pressable accessibilityRole="button" onPress={() => collect("library")} style={{ minHeight: 48, justifyContent: "center", alignItems: "center" }}>
            <Text style={[type.h3, { color: colors.onInk, textDecorationLine: "underline" }]}>Kies uit galerij</Text>
          </Pressable>
        </View>
      </Paper>
    );
  }

  if (step.kind === "collect") {
    const full = step.uris.length >= MAX_PHOTOS;
    const w = Math.min(190, (width - PAGE * 2) * 0.52);
    return (
      <Paper onClose={() => router.back()}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.prints} contentContainerStyle={styles.printsRow}>
          {step.uris.map((uri, i) => (
            <View key={uri + i} style={{ transform: [{ rotate: i % 2 ? "2deg" : "-2deg" }] }}>
              <Image source={{ uri }} style={[styles.print, { width: w, height: w * 1.3 }]} contentFit="cover" />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Foto ${i + 1} weghalen`}
                hitSlop={8}
                onPress={() => {
                  const uris = step.uris.filter((_, k) => k !== i);
                  setStep(uris.length ? { kind: "collect", uris } : { kind: "pick" });
                }}
                style={styles.printClose}
              >
                <Icon name="close" size={16} color={colors.ink} weight="bold" />
              </Pressable>
            </View>
          ))}
        </ScrollView>
        <View style={styles.start}>
          <Text style={[type.title, { color: colors.onInk }]}>{step.uris.length === 1 ? "Een foto" : `${step.uris.length} foto's`}</Text>
          <Text style={[type.body, styles.onPlum]}>{full ? "Meer heeft Closeth niet nodig." : NEXT_TIP[step.uris.length - 1]}</Text>
          {!full && (
            <View style={{ flexDirection: "row", gap: space.md }}>
              <Pressable accessibilityRole="button" onPress={() => collect("camera")} style={({ pressed }) => [styles.dashed, pressed && { opacity: 0.7 }]}>
                <Icon name="camera" size={20} color={colors.onInk} weight="regular" />
                <Text style={[type.h3, { color: colors.onInk }]}>Nog een</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => collect("library")} style={({ pressed }) => [styles.dashed, pressed && { opacity: 0.7 }]}>
                <Text style={[type.h3, { color: colors.onInk }]}>Uit galerij</Text>
              </Pressable>
            </View>
          )}
          <Button label="Klaar, knip maar uit" icon="needle" variant="secondary" onPress={() => process(step.uris)} size="lg" />
        </View>
      </Paper>
    );
  }

  if (step.kind === "working") {
    return (
      <Paper onClose={() => router.back()}>
        <View style={styles.working}>
          <Image source={{ uri: step.uris[0] }} style={styles.preview} contentFit="cover" />
          <View style={styles.workingRow}>
            <ActivityIndicator color={colors.onInk} />
            <Text style={[type.h3, { color: colors.onInk }]}>{step.label}</Text>
          </View>
        </View>
      </Paper>
    );
  }

  const f = step.fields, unsure = new Set(step.uncertain);
  const quality = photosOf(step.item).find((p) => p.path === step.item.image_path)?.quality;
  const rough = quality !== undefined && quality < GOOD_CUTOUT && photosOf(step.item).length < MAX_PHOTOS;
  const season = (x: Season) => f.seasons.includes(x);
  return (
    <Paper onClose={() => router.back()}>
      <View style={styles.hanging}>
        <Hanger width={190} kind={f.category === "bottom" ? "clips" : "shoulders"} />
        <Cutout item={step.item} width={width * 0.78} height={236} align="top" style={{ marginTop: -44 }} />
      </View>

      <View style={styles.label}>
        <View style={styles.stitch} />
        <Text style={type.title}>{f.name ?? "Wat is dit?"}</Text>
        {step.aiFailed && <Text style={[type.small, { color: colors.danger }]}>{step.aiFailed}</Text>}
        <View>
          <Row name="soort" value={f.subcategory ?? (f.category ? CATEGORY_SINGULAR[f.category].toLowerCase() : null)} unsure={unsure.has("category") || unsure.has("subcategory")} onPress={() => setEditing(true)} />
          <Row name="kleur" value={f.colors.join(", ") || f.primary_color} unsure={unsure.has("primary_color")} onPress={() => setEditing(true)} />
          <Row name="patroon" value={f.pattern ? PATTERN_LABELS[f.pattern].toLowerCase() : null} unsure={unsure.has("pattern")} onPress={() => setEditing(true)} />
          <Row name="stof" value={f.materials.join(", ") || null} unsure={unsure.has("materials")} onPress={() => setEditing(true)} />
        </View>
        <View style={styles.seasons}>
          {SEASONS.map((x) => (
            <Pressable
              key={x}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: season(x) }}
              accessibilityLabel={SEASON_LABELS[x]}
              onPress={() => setStep({ ...step, fields: { ...f, seasons: season(x) ? f.seasons.filter((v) => v !== x) : [...f.seasons, x] } })}
              style={styles.season}
            >
              <Icon name={SEASON_ICONS[x]} size={26} color={season(x) ? colors.ink : colors.muted} weight={season(x) ? "regular" : "light"} />
              <Text style={[type.eyebrow, season(x) ? { color: colors.ink } : { textDecorationLine: "line-through" }]}>{SEASON_LABELS[x].toLowerCase()}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      {editing ? (
        <View style={styles.editor}>
          <ItemEditor value={f} onChange={(fields) => setStep({ ...step, fields, uncertain: [] })} />
        </View>
      ) : (
        <Text style={[type.body, styles.onPlum]}>
          {unsure.size > 0 ? "Wat omstikt is, weten we niet zeker. Tik erop als het niet klopt." : "Klopt er iets niet? Tik op de regel om hem te wijzigen."}
        </Text>
      )}
      <View style={{ gap: space.md }}>
        {rough && (
          <Text style={[type.body, { color: colors.onInk }]}>
            De uitsnede is niet helemaal netjes. Leg het op een effen vloer of bed en maak er nog een foto bij.
          </Text>
        )}
        <PhotoStrip
          dark
          item={step.item}
          onAdd={askMore}
          onChoose={(p) => setStep({ ...step, item: { ...step.item, image_path: p.path, cutout_path: p.cutout_path, cutout_ratio: p.cutout_ratio } })}
        />
        {step.item.cutout_path && (
          <Pressable accessibilityRole="button" onPress={() => setStep({ ...step, item: { ...step.item, cutout_path: null } })} style={styles.whole}>
            <Text style={[type.eyebrow, styles.onPlum, { textDecorationLine: "underline" }]}>toch liever de hele foto</Text>
          </Pressable>
        )}
      </View>
      <Button label="Hang aan de rail" icon="wardrobe" variant="secondary" onPress={save} loading={saving} disabled={!f.category} size="lg" />
    </Paper>
  );
}

/** Pruimen achtergrond met sluitknop, voor het hele toevoegscherm. */
function Paper({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.plum}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={[styles.scroll, { paddingTop: insets.top + space.md, paddingBottom: insets.bottom + space.xxl }]} keyboardShouldPersistTaps="handled">
        <Pressable accessibilityRole="button" accessibilityLabel="Sluiten" onPress={onClose} style={styles.close}>
          <Icon name="close" size={22} color={colors.ink} weight="regular" />
        </Pressable>
        {children}
      </ScrollView>
    </View>
  );
}

function Row({ name, value, unsure, onPress }: { name: string; value: string | null; unsure: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${name}: ${value ?? "onbekend"}${unsure ? ", niet zeker" : ""}. Wijzigen`} onPress={onPress} style={styles.row}>
      <Text style={type.eyebrow}>{name}</Text>
      <View style={[styles.value, (unsure || !value) && styles.unsure]}>
        <Text style={styles.valueText} numberOfLines={1}>
          {value ? (unsure ? `${value}?` : value) : "vul in"}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  plum: { flex: 1, backgroundColor: colors.smart },
  scroll: { paddingHorizontal: PAGE, gap: space.xl, flexGrow: 1 },
  close: { width: 48, height: 48, borderRadius: 14, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center" },
  onPlum: { color: colors.smartSoft },
  start: { flex: 1, justifyContent: "flex-end", gap: space.lg },
  bareHanger: { flex: 1, minHeight: 200, alignItems: "center", justifyContent: "center" },
  whole: { minHeight: 44, justifyContent: "center" },
  prints: { flexGrow: 0, marginHorizontal: -PAGE },
  printsRow: { gap: space.lg, paddingHorizontal: PAGE + 6, paddingVertical: space.xl },
  print: { borderRadius: 6, borderWidth: 6, borderColor: colors.bg },
  printClose: { position: "absolute", right: -8, top: -8, width: 34, height: 34, borderRadius: 10, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center" },
  dashed: { flex: 1, height: 54, flexDirection: "row", gap: space.sm, alignItems: "center", justifyContent: "center", borderRadius: 16, borderWidth: 2, borderStyle: "dashed", borderColor: colors.pink },
  working: { flex: 1, alignItems: "center", justifyContent: "center", gap: space.xl },
  preview: { width: 240, height: 320, borderRadius: 8, borderWidth: 6, borderColor: colors.bg, transform: [{ rotate: "-2deg" }] },
  workingRow: { flexDirection: "row", alignItems: "center", gap: space.md },
  hanging: { alignItems: "center", marginTop: -space.xxxl },
  label: {
    marginTop: -76,
    marginHorizontal: space.sm,
    paddingHorizontal: space.xl,
    paddingTop: 34,
    paddingBottom: space.xl,
    gap: space.lg,
    backgroundColor: colors.bg,
    transform: [{ rotate: "-1.4deg" }],
  },
  stitch: { position: "absolute", top: 14, left: 10, right: 10, height: 0, borderTopWidth: 3, borderStyle: "dashed", borderColor: colors.accent },
  row: {
    minHeight: 46,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.md,
    borderTopWidth: 1,
    borderColor: "#D8D0C4",
  },
  value: { flexShrink: 1, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, borderWidth: 2, borderStyle: "dashed", borderColor: "transparent", marginRight: -10 },
  unsure: { borderColor: colors.accent },
  valueText: { fontFamily: fonts.monoMedium, fontSize: 14, lineHeight: 19, color: colors.ink },
  seasons: { flexDirection: "row", justifyContent: "space-between" },
  season: { alignItems: "center", gap: 4, minWidth: 52, minHeight: 48 },
  editor: { backgroundColor: colors.bg, borderRadius: 16, paddingHorizontal: space.lg, paddingBottom: space.lg },
});
