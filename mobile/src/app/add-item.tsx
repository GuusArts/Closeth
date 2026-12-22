import { Image } from "expo-image";
import { router } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, Text, View } from "react-native";
import { AiBadge } from "@/components/AiBadge";
import { Button } from "@/components/Button";
import { ItemEditor, fieldsFrom, type ItemFields } from "@/components/ItemEditor";
import { Screen } from "@/components/Screen";
import { classifyItem, errorMessage, reviewHint, pickImage, uploadImage, type PickSource } from "@/lib/api";
import { useUserId } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { colors, radius, space, type } from "@/lib/theme";
import type { ClothingItem } from "@/lib/types";
import { Icon } from "@/components/Icon";

type Step =
  | { kind: "pick" }
  | { kind: "working"; uri: string; label: string }
  | { kind: "review"; uri: string; item: ClothingItem; fields: ItemFields; aiFailed?: string; hint?: string };

export default function AddItem() {
  const userId = useUserId();
  const [step, setStep] = useState<Step>({ kind: "pick" });
  const [saving, setSaving] = useState(false);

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

      setStep({ kind: "working", uri, label: "Kledingstuk herkennen…" });
      try {
        const res = await classifyItem(item.id);
        if (res.ok && res.item) {
          setStep({ kind: "review", uri, item: res.item, fields: fieldsFrom(res.item), hint: reviewHint(res.uncertain) });
        } else {
          setStep({ kind: "review", uri, item, fields: fieldsFrom(item), aiFailed: "Geen kledingstuk herkend. Vul de kenmerken zelf in." });
        }
      } catch (err) {
        setStep({ kind: "review", uri, item, fields: fieldsFrom(item), aiFailed: errorMessage(err) });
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
      .update({ ...step.fields, ai_status: "done", ai_error: null })
      .eq("id", step.item.id);
    setSaving(false);
    if (error) Alert.alert("Opslaan mislukt", error.message);
    else router.back();
  }

  if (step.kind === "pick") {
    return (
      <Screen edges={[]}>
        <View style={styles.pick}>
          <View style={styles.illustration}>
            <Icon name="camera" size={32} color={colors.primary} />
          </View>
          <Text style={[type.display, styles.center]}>Fotografeer een kledingstuk</Text>
          <Text style={[type.small, styles.center]}>
            Leg het plat neer of hang het op, tegen een rustige achtergrond. Closeth herkent type, kleur en
            patroon en stelt seizoen en stijl voor.
          </Text>
          <View style={styles.actions}>
            <Button label="Maak een foto" icon="camera" onPress={() => start("camera")} size="lg" />
            <Button label="Kies uit galerij" icon="library" variant="secondary" onPress={() => start("library")} size="lg" />
          </View>
        </View>
      </Screen>
    );
  }

  if (step.kind === "working") {
    return (
      <Screen edges={[]}>
        <View style={styles.working}>
          <View>
            <Image source={{ uri: step.uri }} style={styles.preview} contentFit="cover" />
            <View style={styles.imageBadge}>
              <AiBadge label={step.label.replace("…", "")} pulsing onImage />
            </View>
          </View>
          <View style={styles.workingRow}>
            <ActivityIndicator color={colors.ink} />
            <Text style={type.bodyMedium}>{step.label}</Text>
          </View>
        </View>
      </Screen>
    );
  }

  return (
    <Screen edges={["bottom"]}>
      <View>
        <Image source={{ uri: step.uri }} style={styles.reviewImage} contentFit="cover" accessibilityLabel="Foto van het kledingstuk" />
        {!step.aiFailed && (
          <View style={styles.imageBadge}>
            <AiBadge label="Automatisch herkend" onImage />
          </View>
        )}
      </View>
      {step.aiFailed ? (
        <View style={[styles.notice, styles.noticeWarn]}>
          <Icon name="warning" size={18} color={colors.danger} weight="regular" />
          <Text style={[type.small, { color: colors.danger, flex: 1 }]}>{step.aiFailed}</Text>
        </View>
      ) : (
        <Text style={[type.small, styles.hint]}>
          {step.hint ?? "Controleer de kenmerken en pas aan waar nodig."}
        </Text>
      )}
      <ItemEditor value={step.fields} onChange={(fields) => setStep({ ...step, fields })} />
      <Button label="Opslaan in mijn kast" onPress={save} loading={saving} size="lg" style={{ marginTop: space.xl }} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  pick: { flex: 1, alignItems: "center", gap: space.md, paddingTop: space.xxl * 1.5 },
  illustration: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: space.sm,
  },
  center: { textAlign: "center" },
  actions: { alignSelf: "stretch", gap: space.md, marginTop: space.xl },
  working: { alignSelf: "stretch", gap: space.xl, paddingTop: space.xl },
  preview: { width: "100%", aspectRatio: 3 / 4, borderRadius: radius.hero },
  imageBadge: { position: "absolute", left: space.md, bottom: space.md },
  hint: { marginVertical: space.lg },
  workingRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space.md },
  reviewImage: { width: "100%", aspectRatio: 1, borderRadius: radius.hero, marginTop: space.md, backgroundColor: colors.surfaceAlt },
  notice: {
    flexDirection: "row",
    gap: space.sm,
    alignItems: "center",
    borderRadius: radius.sm,
    padding: space.md,
    marginVertical: space.lg,
  },
  noticeWarn: { backgroundColor: colors.dangerSoft },
});
