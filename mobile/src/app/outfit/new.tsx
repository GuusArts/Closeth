import { router } from "expo-router";
import { useMemo, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Button } from "@/components/Button";
import { EmptyState } from "@/components/EmptyState";
import { FitCard } from "@/components/FitCard";
import { ItemImage } from "@/components/ItemImage";
import { OutfitCollage } from "@/components/OutfitCollage";
import { Screen } from "@/components/Screen";
import { SectionHeader } from "@/components/SectionHeader";
import { useUserId } from "@/lib/auth";
import { useItems } from "@/lib/data";
import { supabase } from "@/lib/supabase";
import { CATEGORIES, CATEGORY_LABELS, type Category } from "@/lib/taxonomy";
import { colors, fonts, radius, space, type } from "@/lib/theme";
import type { ClothingItem } from "@/lib/types";
import { Icon } from "@/components/Icon";

const MAX_PER_CATEGORY: Record<Category, number> = {
  top: 1,
  bottom: 1,
  dress: 1,
  outerwear: 1,
  shoes: 1,
  accessory: 2,
};

export default function NewOutfit() {
  const userId = useUserId();
  const { data: items } = useItems();
  const [name, setName] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const byCategory = useMemo(() => {
    const map = new Map<Category, ClothingItem[]>();
    for (const item of items) {
      if (!item.category) continue;
      map.set(item.category, [...(map.get(item.category) ?? []), item]);
    }
    return map;
  }, [items]);

  const chosen = selected.map((id) => items.find((i) => i.id === id)).filter((x): x is ClothingItem => Boolean(x));
  const has = (c: Category) => chosen.some((i) => i.category === c);
  const complete = (has("dress") && !has("top") && !has("bottom")) || (!has("dress") && has("top") && has("bottom"));

  function toggle(item: ClothingItem) {
    if (!item.category) return;
    const cat = item.category;
    if (selected.includes(item.id)) {
      setSelected(selected.filter((id) => id !== item.id));
      return;
    }
    let next = [...selected];
    const sameCat = chosen.filter((i) => i.category === cat);
    if (sameCat.length >= MAX_PER_CATEGORY[cat]) next = next.filter((id) => id !== sameCat[0].id);
    // Jurk en top/broek sluiten elkaar uit.
    if (cat === "dress") next = next.filter((id) => !["top", "bottom"].includes(items.find((i) => i.id === id)?.category ?? ""));
    if (cat === "top" || cat === "bottom") next = next.filter((id) => items.find((i) => i.id === id)?.category !== "dress");
    setSelected([...next, item.id]);
  }

  async function save() {
    setSaving(true);
    const { data: outfit, error } = await supabase
      .from("outfits")
      .insert({ user_id: userId, name: name.trim() || "Mijn outfit", source: "manual" })
      .select()
      .single();
    if (error || !outfit) {
      setSaving(false);
      return Alert.alert("Opslaan mislukt", error?.message ?? "Onbekende fout");
    }
    const ordered = [...chosen].sort((a, b) => CATEGORIES.indexOf(a.category!) - CATEGORIES.indexOf(b.category!));
    const { error: linkError } = await supabase
      .from("outfit_items")
      .insert(ordered.map((item, position) => ({ outfit_id: outfit.id, item_id: item.id, user_id: userId, position })));
    setSaving(false);
    if (linkError) return Alert.alert("Opslaan mislukt", linkError.message);
    router.replace({ pathname: "/outfit/[id]", params: { id: outfit.id } });
  }

  if (items.length === 0) {
    return (
      <Screen edges={["bottom"]}>
        <EmptyState icon="wardrobe" title="Je kast is leeg" text="Voeg eerst kledingstukken toe om outfits samen te stellen." />
      </Screen>
    );
  }

  return (
    <Screen edges={["bottom"]}>
      <View style={styles.preview}>
        <OutfitCollage items={chosen} size={120} />
        <View style={{ flex: 1, gap: space.sm }}>
          <Text style={type.label} nativeID="outfit-name">
            Naam
          </Text>
          <TextInput
            accessibilityLabelledBy="outfit-name"
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder="Bijv. Vrijdag op kantoor"
            placeholderTextColor={colors.muted}
          />
          <Text style={type.small}>
            {complete ? `${chosen.length} stukken gekozen` : "Kies een bovenstuk en broek/rok, of een jurk"}
          </Text>
        </View>
      </View>

      <FitCard
        itemIds={selected}
        onSwap={(swap) => setSelected(selected.map((id) => (id === swap.remove_id ? swap.add_id : id)))}
      />

      {CATEGORIES.map((cat) => {
        const list = byCategory.get(cat) ?? [];
        if (list.length === 0) return null;
        return (
          <View key={cat}>
            <SectionHeader title={CATEGORY_LABELS[cat]} right={cat === "accessory" ? <Text style={type.small}>max. 2</Text> : undefined} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.md }}>
              {list.map((item) => {
                const on = selected.includes(item.id);
                return (
                  <Pressable
                    key={item.id}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={item.name ?? "Kledingstuk"}
                    onPress={() => toggle(item)}
                    style={[styles.pickCard, on && styles.pickCardOn]}
                  >
                    <ItemImage path={item.image_path} style={styles.pickImage} />
                    {on && (
                      <View style={styles.check}>
                        <Icon name="check" size={14} color={colors.onInk} weight="bold" />
                      </View>
                    )}
                    <Text style={styles.pickLabel} numberOfLines={1}>
                      {item.name ?? item.subcategory ?? ""}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        );
      })}

      <Button label="Outfit opslaan" onPress={save} disabled={!complete} loading={saving} size="lg" style={{ marginTop: space.xxl }} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  preview: {
    flexDirection: "row",
    gap: space.lg,
    alignItems: "center",
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    padding: space.md,
    marginTop: space.md,
  },
  input: {
    minHeight: 46,
    borderRadius: radius.input,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.bg,
    paddingHorizontal: space.md,
    fontFamily: fonts.body,
    fontSize: 15,
    color: colors.ink,
  },
  pickCard: { width: 108, gap: 6, borderRadius: radius.card + 3, padding: 3, borderWidth: 1.5, borderColor: "transparent" },
  pickCardOn: { borderColor: colors.primary },
  pickImage: { width: 99, height: 132, borderRadius: radius.card - 2, backgroundColor: colors.surfaceAlt },
  pickLabel: { fontFamily: fonts.bodyMedium, fontSize: 12, color: colors.ink, paddingHorizontal: 2 },
  check: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
});
