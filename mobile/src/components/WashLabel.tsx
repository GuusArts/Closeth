import { Pressable, StyleSheet, Text, View } from "react-native";
import type { UncertainField } from "@/lib/api";
import { SEASON_ICONS } from "@/lib/icons";
import { CATEGORY_SINGULAR, PATTERN_LABELS, SEASONS, SEASON_LABELS, type Season } from "@/lib/taxonomy";
import { colors, fonts, space, type } from "@/lib/theme";
import type { ClothingItem } from "@/lib/types";
import { Icon } from "./Icon";

interface Props {
  item: ClothingItem;
  /** Waar Closeth niet zeker van is; dat krijgt een stiksel eromheen. */
  unsure?: string[];
  onEdit: () => void;
  onSeasons: (seasons: Season[]) => void;
}

/** Wat Closeth over een stuk weet, als het waslabel in de kleding. Tik op een regel om hem te wijzigen. */
export function WashLabel({ item: i, unsure = [], onEdit, onSeasons }: Props) {
  const doubt = (...fields: UncertainField[]) => fields.some((f) => unsure.includes(f));
  const rows: [string, string | null, boolean][] = [
    ["soort", i.subcategory ?? (i.category ? CATEGORY_SINGULAR[i.category].toLowerCase() : null), doubt("category", "subcategory")],
    ["kleur", i.colors.join(", ") || i.primary_color, doubt("primary_color")],
    ["patroon", i.pattern ? (PATTERN_LABELS[i.pattern]?.toLowerCase() ?? i.pattern) : null, doubt("pattern")],
    ["stof", i.materials.join(", ") || null, doubt("materials")],
  ];
  if (i.brand) rows.push(["merk", i.brand, false]);
  return (
    <View style={styles.label}>
      <View style={styles.stitch} />
      <Text style={type.display} accessibilityRole="header">
        {i.name ?? "Wat is dit?"}
      </Text>
      <View>
        {rows.map(([name, value, maybe]) => (
          <Pressable key={name} accessibilityRole="button" accessibilityLabel={`${name}: ${value ?? "onbekend"}${maybe ? ", niet zeker" : ""}. Wijzigen`} onPress={onEdit} style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}>
            <Text style={type.eyebrow}>{name}</Text>
            <View style={[styles.value, (maybe || !value) && styles.unsure]}>
              <Text style={styles.valueText} numberOfLines={1}>
                {value ? (maybe ? `${value}?` : value) : "vul in"}
              </Text>
            </View>
          </Pressable>
        ))}
      </View>
      <View style={styles.seasons}>
        {SEASONS.map((x) => {
          const on = i.seasons.includes(x);
          return (
            <Pressable
              key={x}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={SEASON_LABELS[x]}
              onPress={() => onSeasons(on ? i.seasons.filter((v) => v !== x) : [...i.seasons, x])}
              style={({ pressed }) => [styles.season, pressed && { transform: [{ scale: 0.9 }] }]}
            >
              <Icon name={SEASON_ICONS[x]} size={26} color={on ? colors.ink : colors.muted} weight={on ? "regular" : "light"} />
              <Text style={[type.eyebrow, on ? { color: colors.ink } : { textDecorationLine: "line-through" }]}>{SEASON_LABELS[x].toLowerCase()}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  label: { paddingHorizontal: space.xl, paddingTop: 34, paddingBottom: space.xl, gap: space.lg, backgroundColor: colors.surface },
  stitch: { position: "absolute", top: 14, left: 10, right: 10, height: 0, borderTopWidth: 3, borderStyle: "dashed", borderColor: colors.accent },
  row: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md, borderTopWidth: 1, borderColor: colors.line },
  value: { flexShrink: 1, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, borderWidth: 2, borderStyle: "dashed", borderColor: "transparent", marginRight: -10 },
  unsure: { borderColor: colors.accent },
  valueText: { fontFamily: fonts.monoMedium, fontSize: 14, lineHeight: 19, color: colors.ink },
  seasons: { flexDirection: "row", justifyContent: "space-between" },
  season: { alignItems: "center", gap: 4, minWidth: 52, minHeight: 48 },
});
