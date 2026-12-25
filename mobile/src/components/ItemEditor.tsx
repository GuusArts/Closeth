import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import {
  CATEGORIES,
  CATEGORY_SINGULAR,
  FORMALITY,
  FORMALITY_LABELS,
  PATTERNS,
  PATTERN_LABELS,
  SEASONS,
  SEASON_LABELS,
  type Category,
  type Formality,
  type Season,
} from "@/lib/taxonomy";
import { FABRIC_LABELS, FABRICS } from "@/lib/fabric";
import { colors, fonts, radius, space, type } from "@/lib/theme";
import type { ClothingItem } from "@/lib/types";
import { CATEGORY_ICONS, SEASON_ICONS } from "@/lib/icons";
import { Chip } from "./Chip";
import { Icon } from "./Icon";
import { ChipRow } from "./ChipRow";

export type ItemFields = Pick<
  ClothingItem,
  | "name"
  | "category"
  | "subcategory"
  | "primary_color"
  | "colors"
  | "pattern"
  | "materials"
  | "fabric"
  | "fabric_by_hand"
  | "seasons"
  | "formality"
  | "warmth"
  | "brand"
>;

export function fieldsFrom(item: ClothingItem): ItemFields {
  return {
    name: item.name,
    category: item.category,
    subcategory: item.subcategory,
    primary_color: item.primary_color,
    colors: item.colors,
    pattern: item.pattern,
    materials: item.materials,
    fabric: item.fabric,
    fabric_by_hand: item.fabric_by_hand,
    seasons: item.seasons,
    formality: item.formality,
    warmth: item.warmth,
    brand: item.brand,
  };
}

interface Props {
  value: ItemFields;
  onChange: (next: ItemFields) => void;
}

/** Formulier om (door de AI ingevulde) kenmerken te controleren en aan te passen. */
export function ItemEditor({ value, onChange }: Props) {
  const set = <K extends keyof ItemFields>(key: K, v: ItemFields[K]) => onChange({ ...value, [key]: v });
  const toggleSeason = (s: Season) =>
    set("seasons", value.seasons.includes(s) ? value.seasons.filter((x) => x !== s) : [...value.seasons, s]);

  return (
    <View style={styles.root}>
      <Field label="Naam">
        <TextInput
          style={styles.input}
          value={value.name ?? ""}
          onChangeText={(t) => set("name", t)}
          placeholder="Bijv. lichtblauwe jeans"
          placeholderTextColor={colors.muted}
          accessibilityLabel="Naam"
        />
      </Field>

      <Field label="Categorie">
        <ChipRow wrap>
          {CATEGORIES.map((c: Category) => (
            <Chip key={c} icon={CATEGORY_ICONS[c]} label={CATEGORY_SINGULAR[c]} selected={value.category === c} onPress={() => set("category", c)} />
          ))}
        </ChipRow>
      </Field>

      <Field label="Type">
        <TextInput
          style={styles.input}
          value={value.subcategory ?? ""}
          onChangeText={(t) => set("subcategory", t)}
          placeholder="Bijv. t-shirt, jeans, sneakers"
          placeholderTextColor={colors.muted}
          accessibilityLabel="Type"
        />
      </Field>

      <Field label="Seizoen">
        <ChipRow wrap>
          {SEASONS.map((s) => (
            <Chip key={s} icon={SEASON_ICONS[s]} label={SEASON_LABELS[s]} selected={value.seasons.includes(s)} onPress={() => toggleSeason(s)} />
          ))}
        </ChipRow>
      </Field>

      <Field label="Formaliteit">
        <ChipRow wrap>
          {FORMALITY.map((f: Formality) => (
            <Chip key={f} label={FORMALITY_LABELS[f]} selected={value.formality === f} onPress={() => set("formality", f)} />
          ))}
        </ChipRow>
      </Field>

      <Field label="Materiaal">
        <TagInput values={value.materials} onChange={(v) => set("materials", v)} placeholder="Materiaal toevoegen" />
      </Field>

      {value.category !== "shoes" && value.category !== "accessory" && (
        <Field label="Stof">
          <Text style={[type.small, { marginTop: -space.xs }]}>Hiermee strijkt Closeth het stuk en weet het hoe het beweegt.</Text>
          <ChipRow wrap>
            {FABRICS.map((f) => (
              <Chip key={f} label={FABRIC_LABELS[f]} selected={value.fabric === f} onPress={() => onChange({ ...value, fabric: f, fabric_by_hand: true })} />
            ))}
          </ChipRow>
        </Field>
      )}

      <Field label="Kleuren">
        <TagInput
          values={value.colors}
          onChange={(v) => onChange({ ...value, colors: v, primary_color: value.primary_color ?? v[0] ?? null })}
          placeholder="Kleur toevoegen"
        />
      </Field>

      <Field label="Patroon">
        <ChipRow wrap>
          {PATTERNS.map((p) => (
            <Chip key={p} label={PATTERN_LABELS[p]} selected={value.pattern === p} onPress={() => set("pattern", p)} />
          ))}
        </ChipRow>
      </Field>

      <Field label="Warmte">
        <WarmthPicker value={value.warmth} onChange={(w) => set("warmth", w)} />
      </Field>

      <Field label="Merk">
        <TextInput
          style={styles.input}
          value={value.brand ?? ""}
          onChangeText={(t) => set("brand", t || null)}
          placeholder="Optioneel"
          placeholderTextColor={colors.muted}
          accessibilityLabel="Merk"
        />
      </Field>
    </View>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.field}>
      <Text style={type.bodyMedium}>{label}</Text>
      {children}
    </View>
  );
}

function TagInput({
  values,
  onChange,
  placeholder,
}: {
  values: string[];
  onChange: (v: string[]) => void;
  placeholder: string;
}) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const v = draft.trim().toLowerCase();
    if (v && !values.includes(v)) onChange([...values, v]);
    setDraft("");
  };
  return (
    <View style={{ gap: space.sm }}>
      <ChipRow wrap>
        {values.map((v) => (
          <Chip key={v} label={v} icon="close" selected onPress={() => onChange(values.filter((x) => x !== v))} />
        ))}
      </ChipRow>
      <View style={styles.tagRow}>
        <TextInput
          style={[styles.input, { flex: 1 }]}
          value={draft}
          onChangeText={setDraft}
          onSubmitEditing={add}
          placeholder={placeholder}
          placeholderTextColor={colors.muted}
          accessibilityLabel={placeholder}
          returnKeyType="done"
        />
        <Pressable accessibilityRole="button" accessibilityLabel={placeholder} onPress={add} style={styles.addBtn}>
          <Icon name="add" size={18} color={colors.ink} weight="regular" />
        </Pressable>
      </View>
    </View>
  );
}

export function WarmthPicker({ value, onChange }: { value: number | null; onChange?: (w: number) => void }) {
  return (
    <View style={styles.dots} accessibilityLabel={`Warmte ${value ?? "onbekend"} van 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Pressable
          key={n}
          accessibilityRole={onChange ? "button" : undefined}
          accessibilityLabel={`Warmte ${n}`}
          disabled={!onChange}
          onPress={() => onChange?.(n)}
          hitSlop={{ top: 12, bottom: 12, left: 2, right: 2 }}
          style={[styles.dot, value != null && n <= value && styles.dotOn]}
        />
      ))}
      <Text style={[type.small, { marginLeft: space.sm }]}>
        {value == null ? "—" : value <= 2 ? "Luchtig" : value === 3 ? "Gemiddeld" : "Warm"}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.xl },
  field: { gap: space.sm },
  input: {
    minHeight: 50,
    borderRadius: radius.card,
    backgroundColor: colors.surface,
    paddingHorizontal: space.md,
    fontFamily: fonts.body,
    fontSize: 16,
    color: colors.ink,
  },
  tagRow: { flexDirection: "row", gap: space.sm, alignItems: "center" },
  addBtn: {
    width: 50,
    height: 50,
    borderRadius: radius.card,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  dots: { flexDirection: "row", alignItems: "center", gap: 5, minHeight: 28 },
  dot: { width: 28, height: 6, borderRadius: 3, backgroundColor: colors.line },
  dotOn: { backgroundColor: colors.ink },
});
