import { type ReactNode, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import Animated, { FadeInUp } from "react-native-reanimated";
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
import { type Fabric, FABRIC_LABELS, FABRICS } from "@/lib/fabric";
import { tick } from "@/lib/feel";
import { colors, fonts, radius, space, type } from "@/lib/theme";
import type { ClothingItem } from "@/lib/types";
import { CATEGORY_ICONS } from "@/lib/icons";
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
  /** Deze regel staat meteen open. */
  start?: string;
}

/** Wat er over een stuk bekend is, op een rij. Tik op een regel om hem open te klappen en aan te passen; de rest blijft dicht. */
export function ItemEditor({ value, onChange, start }: Props) {
  const [open, setOpen] = useState<string | null>(start ?? null);
  const set = <K extends keyof ItemFields>(key: K, v: ItemFields[K]) => onChange({ ...value, [key]: v });
  /** Een keuze is meteen klaar: dan klapt de regel weer dicht. */
  const pick = (next: Partial<ItemFields>) => {
    onChange({ ...value, ...next });
    setOpen(null);
  };
  const toggleSeason = (s: Season) =>
    set("seasons", value.seasons.includes(s) ? value.seasons.filter((x) => x !== s) : [...value.seasons, s]);
  const text = (key: "name" | "subcategory" | "brand", label: string, placeholder: string) => (
    <TextInput
      style={styles.input}
      value={value[key] ?? ""}
      onChangeText={(t) => set(key, key === "brand" ? t || null : t)}
      onSubmitEditing={() => setOpen(null)}
      placeholder={placeholder}
      placeholderTextColor={colors.muted}
      accessibilityLabel={label}
      returnKeyType="done"
      autoFocus
    />
  );
  const rows: { label: string; now?: string | null; field: ReactNode }[] = [
    { label: "Naam", now: value.name, field: text("name", "Naam", "Bijv. lichtblauwe jeans") },
    {
      label: "Categorie",
      now: value.category && CATEGORY_SINGULAR[value.category as Category],
      field: (
        <ChipRow wrap>
          {CATEGORIES.map((c: Category) => (
            <Chip key={c} icon={CATEGORY_ICONS[c]} label={CATEGORY_SINGULAR[c]} selected={value.category === c} onPress={() => pick({ category: c })} />
          ))}
        </ChipRow>
      ),
    },
    { label: "Soort", now: value.subcategory, field: text("subcategory", "Soort", "Bijv. t-shirt, jeans, sneakers") },
    {
      label: "Kleur",
      now: value.colors.join(", "),
      field: <TagInput values={value.colors} onChange={(v) => onChange({ ...value, colors: v, primary_color: v.includes(value.primary_color ?? "") ? value.primary_color : (v[0] ?? null) })} placeholder="Kleur toevoegen" />,
    },
    { label: "Materiaal", now: value.materials.join(", "), field: <TagInput values={value.materials} onChange={(v) => set("materials", v)} placeholder="Materiaal toevoegen" /> },
    ...(value.category !== "shoes" && value.category !== "accessory"
      ? [
          {
            label: "Stof",
            now: value.fabric && FABRIC_LABELS[value.fabric as Fabric],
            field: (
              <>
                <Text style={type.small}>Hiermee strijkt Closeth het stuk en weet het hoe het beweegt.</Text>
                <ChipRow wrap>
                  {FABRICS.map((f) => (
                    <Chip key={f} label={FABRIC_LABELS[f]} selected={value.fabric === f} onPress={() => pick({ fabric: f, fabric_by_hand: true })} />
                  ))}
                </ChipRow>
              </>
            ),
          },
        ]
      : []),
    {
      label: "Patroon",
      now: value.pattern && PATTERN_LABELS[value.pattern as keyof typeof PATTERN_LABELS],
      field: (
        <ChipRow wrap>
          {PATTERNS.map((p) => (
            <Chip key={p} label={PATTERN_LABELS[p]} selected={value.pattern === p} onPress={() => pick({ pattern: p })} />
          ))}
        </ChipRow>
      ),
    },
    {
      label: "Seizoen",
      now: SEASONS.filter((s) => value.seasons.includes(s)).map((s) => SEASON_LABELS[s]).join(", "),
      field: (
        <ChipRow wrap>
          {SEASONS.map((s) => (
            <Chip key={s} label={SEASON_LABELS[s]} selected={value.seasons.includes(s)} onPress={() => toggleSeason(s)} />
          ))}
        </ChipRow>
      ),
    },
    {
      label: "Netheid",
      now: value.formality && FORMALITY_LABELS[value.formality as Formality],
      field: (
        <ChipRow wrap>
          {FORMALITY.map((f: Formality) => (
            <Chip key={f} label={FORMALITY_LABELS[f]} selected={value.formality === f} onPress={() => pick({ formality: f })} />
          ))}
        </ChipRow>
      ),
    },
    { label: "Warmte", now: warmthWord(value.warmth), field: <WarmthPicker value={value.warmth} onChange={(w) => set("warmth", w)} /> },
    { label: "Merk", now: value.brand, field: text("brand", "Merk", "Bijv. Levi's") },
  ];

  return (
    <View style={styles.root}>
      {rows.map(({ label, now, field }) => (
        <View key={label} style={styles.row}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: open === label }}
            accessibilityLabel={`${label}: ${now || "nog niet ingevuld"}. Tik om te wijzigen`}
            onPress={() => {
              tick();
              setOpen(open === label ? null : label);
            }}
            style={({ pressed }) => [styles.head, pressed && { opacity: 0.5 }]}
          >
            <Text style={[type.body, { color: colors.muted }]}>{label}</Text>
            <Text style={[type.bodyMedium, styles.now]} numberOfLines={1}>
              {now ? now.charAt(0).toUpperCase() + now.slice(1) : "Vul in"}
            </Text>
            <View style={open === label && { transform: [{ rotate: "180deg" }] }}>
              <Icon name="down" size={14} color={colors.muted} weight="bold" />
            </View>
          </Pressable>
          {open === label && (
            <Animated.View entering={FadeInUp.duration(180)} style={styles.field}>
              {field}
            </Animated.View>
          )}
        </View>
      ))}
    </View>
  );
}

const warmthWord = (w: number | null) => (w == null ? null : w <= 2 ? "Luchtig" : w === 3 ? "Gemiddeld" : "Warm");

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
        {warmthWord(value) ?? "—"}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { borderTopWidth: 1, borderColor: colors.line },
  row: { borderBottomWidth: 1, borderColor: colors.line },
  head: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: space.md },
  now: { flex: 1, textAlign: "right" },
  field: { gap: space.md, paddingBottom: space.lg },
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
