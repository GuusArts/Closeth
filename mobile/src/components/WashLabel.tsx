import { Pressable, StyleSheet, Text, View } from "react-native";
import type { UncertainField } from "@/lib/api";
import { CATEGORY_SINGULAR, PATTERN_LABELS, SEASONS, SEASON_LABELS } from "@/lib/taxonomy";
import { colors, space, type } from "@/lib/theme";
import type { ClothingItem } from "@/lib/types";

interface Props {
  item: ClothingItem;
  /** Waar Closeth niet zeker van is; dat krijgt een rode stip. */
  unsure?: string[];
  /** Krijgt de naam van de regel waar je op tikte. */
  onEdit: (row: string) => void;
}

/** Wat Closeth over een stuk weet, als een rustig lijstje. Tik op een regel om hem te wijzigen. */
export function WashLabel({ item: i, unsure = [], onEdit }: Props) {
  const doubt = (...fields: UncertainField[]) => fields.some((f) => unsure.includes(f));
  // Alleen wat er iets toe doet: effen is geen patroon, en de rest staat onder Bewerk.
  const rows: [string, string | null, boolean][] = [
    ["Soort", i.subcategory ?? (i.category ? CATEGORY_SINGULAR[i.category].toLowerCase() : null), doubt("category", "subcategory")],
    ["Kleur", i.colors.join(", ") || i.primary_color, doubt("primary_color")],
    ["Materiaal", i.materials.join(", ") || null, doubt("materials")],
  ];
  if (i.pattern && (i.pattern !== "solid" || doubt("pattern"))) rows.splice(2, 0, ["Patroon", PATTERN_LABELS[i.pattern]?.toLowerCase() ?? i.pattern, doubt("pattern")]);
  if (i.brand) rows.push(["Merk", i.brand, false]);
  if (i.seasons.length) rows.push(["Seizoen", i.seasons.length === SEASONS.length ? "het hele jaar" : SEASONS.filter((x) => i.seasons.includes(x)).map((x) => SEASON_LABELS[x].toLowerCase()).join(", "), false]);
  return (
    <View style={styles.rows}>
      {rows.map(([name, value, maybe]) => (
        <Pressable key={name} accessibilityRole="button" accessibilityLabel={`${name}: ${value ?? "onbekend"}${maybe ? ", niet zeker" : ""}. Wijzigen`} onPress={() => onEdit(name)} style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}>
          <Text style={[type.body, { flex: 1, color: colors.muted }]}>{name}</Text>
          {(maybe || !value) && <View style={styles.dot} />}
          <Text style={[type.bodyMedium, { flexShrink: 1 }, (maybe || !value) && { color: colors.threadText }]} numberOfLines={1}>
            {value ? `${value.charAt(0).toUpperCase()}${value.slice(1)}${maybe ? "?" : ""}` : "Vul in"}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  rows: { borderTopWidth: 1, borderColor: colors.line },
  row: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: space.sm, borderBottomWidth: 1, borderColor: colors.line },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.thread },
});
