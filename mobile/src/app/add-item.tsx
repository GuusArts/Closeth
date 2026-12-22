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
import { classifyItem, errorMessage, pickImage, uploadImage, type PickSource, type UncertainField } from "@/lib/api";
import { useUserId } from "@/lib/auth";
import { SEASON_ICONS } from "@/lib/icons";
import { supabase } from "@/lib/supabase";
import { CATEGORY_SINGULAR, PATTERN_LABELS, SEASONS, SEASON_LABELS, type Season } from "@/lib/taxonomy";
import { colors, fonts, PAGE, space, type } from "@/lib/theme";
import type { ClothingItem } from "@/lib/types";

type Step =
  | { kind: "pick" }
  | { kind: "working"; uri: string; label: string }
  | { kind: "review"; uri: string; item: ClothingItem; fields: ItemFields; aiFailed?: string; uncertain: UncertainField[] };

export default function AddItem() {
  const userId = useUserId();
  const [step, setStep] = useState<Step>({ kind: "pick" });
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const { width } = useWindowDimensions();

  async function start(source: PickSource) {
    let uri: string | undefined;
    try {
      uri = await pickImage(source);
    } catch (err) {
      Alert.alert("Foto kiezen", errorMessage(err));
      return;
    }
    if (!uri) return;

    try {
      setStep({ kind: "working", uri, label: "Foto uploaden…" });
      const path = await uploadImage({ uri, bucket: "wardrobe", folder: userId, maxWidth: 1024 });
      const { data: row, error } = await supabase
        .from("clothing_items")
        .insert({ user_id: userId, image_path: path })
        .select()
        .single();
      if (error) throw error;
      const item = row as ClothingItem;

      setStep({ kind: "working", uri, label: "Uitknippen en label maken…" });
      try {
        const res = await classifyItem(item.id);
        if (res.ok && res.item) {
          setStep({ kind: "review", uri, item: res.item, fields: fieldsFrom(res.item), uncertain: res.uncertain ?? [] });
        } else {
          setStep({ kind: "review", uri, item, fields: fieldsFrom(item), aiFailed: "Geen kledingstuk herkend. Vul de kenmerken zelf in.", uncertain: [] });
        }
      } catch (err) {
        setStep({ kind: "review", uri, item, fields: fieldsFrom(item), aiFailed: errorMessage(err), uncertain: [] });
      }
    } catch (err) {
      Alert.alert("Toevoegen mislukt", errorMessage(err));
      setStep({ kind: "pick" });
    }
  }

  async function save() {
    if (step.kind !== "review") return;
    setSaving(true);
    const { error } = await supabase
      .from("clothing_items")
      .update({ ...step.fields, cutout_path: step.item.cutout_path ?? null, ai_status: "done", ai_error: null })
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
            Leg het plat neer of hang het op, het liefst tegen een rustige achtergrond. Closeth knipt het uit en maakt het label.
          </Text>
          <Button label="Maak een foto" icon="camera" variant="secondary" onPress={() => start("camera")} size="lg" />
          <Pressable accessibilityRole="button" onPress={() => start("library")} style={{ minHeight: 48, justifyContent: "center", alignItems: "center" }}>
            <Text style={[type.h3, { color: colors.onInk, textDecorationLine: "underline" }]}>Kies uit galerij</Text>
          </Pressable>
        </View>
      </Paper>
    );
  }

  if (step.kind === "working") {
    return (
      <Paper onClose={() => router.back()}>
        <View style={styles.working}>
          <Image source={{ uri: step.uri }} style={styles.preview} contentFit="cover" />
          <View style={styles.workingRow}>
            <ActivityIndicator color={colors.onInk} />
            <Text style={[type.h3, { color: colors.onInk }]}>{step.label}</Text>
          </View>
        </View>
      </Paper>
    );
  }

  const f = step.fields, unsure = new Set(step.uncertain);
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
      {step.item.cutout_path && (
        <Pressable accessibilityRole="button" onPress={() => setStep({ ...step, item: { ...step.item, cutout_path: null } })} style={styles.whole}>
          <Text style={[type.eyebrow, styles.onPlum, { textDecorationLine: "underline" }]}>niet mooi uitgeknipt? gebruik de hele foto</Text>
        </Pressable>
      )}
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
  whole: { minHeight: 44, justifyContent: "center", marginVertical: -space.md },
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
