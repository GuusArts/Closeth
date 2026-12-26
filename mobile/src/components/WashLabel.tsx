import { Pressable, StyleSheet, Text, View } from "react-native";
import type { UncertainField } from "@/lib/api";
import { FABRIC_LABELS } from "@/lib/fabric";
import { SEASON_ICONS } from "@/lib/icons";
import { CATEGORY_SINGULAR, PATTERN_LABELS, SEASONS, SEASON_LABELS, type Season } from "@/lib/taxonomy";
import { plainName } from "@/lib/names";
import { colors, radius, space, type } from "@/lib/theme";
import type { ClothingItem } from "@/lib/types";
import { Icon } from "./Icon";

interface Props {
  item: ClothingItem;
  /** Waar Closeth niet zeker van is; dat krijgt een rode stip. */
  unsure?: string[];
  onEdit: () => void;
  onSeasons: (seasons: Season[]) => void;
}

/** Wat Closeth over een stuk weet, als een rustig lijstje. Tik op een regel om hem te wijzigen. */
export function WashLabel({ item: i, unsure = [], onEdit, onSeasons }: Props) {
  const doubt = (...fields: UncertainField[]) => fields.some((f) => unsure.includes(f));
  const rows: [string, string | null, boolean][] = [
    ["Soort", i.subcategory ?? (i.category ? CATEGORY_SINGULAR[i.category].toLowerCase() : null), doubt("category", "subcategory")],
    ["Kleur", i.colors.join(", ") || i.primary_color, doubt("primary_color")],
    ["Patroon", i.pattern ? (PATTERN_LABELS[i.pattern]?.toLowerCase() ?? i.pattern) : null, doubt("pattern")],
    ["Materiaal", i.materials.join(", ") || null, doubt("materials")],
  ];
  if (i.fabric) rows.push(["Stof", FABRIC_LABELS[i.fabric], false]);
  if (i.brand) rows.push(["Merk", i.brand, false]);
  return (
    <View style={styles.label}>
      <Text style={type.display} accessibilityRole="header">
        {i.category || i.name ? plainName(i) : "Wat is dit?"}
      </Text>
      {i.name && i.name !== plainName(i) && <Text style={[type.small, { marginTop: -space.md }]}>{i.name}</Text>}
      <View style={styles.rows}>
        {rows.map(([name, value, maybe]) => (
          <Pressable key={name} accessibilityRole="button" accessibilityLabel={`${name}: ${value ?? "onbekend"}${maybe ? ", niet zeker" : ""}. Wijzigen`} onPress={onEdit} style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}>
            <Text style={[type.body, { flex: 1, color: colors.muted }]}>{name}</Text>
            {(maybe || !value) && <View style={styles.dot} />}
            <Text style={[type.bodyMedium, { flexShrink: 1 }, (maybe || !value) && { color: colors.threadText }]} numberOfLines={1}>
              {value ? `${value.charAt(0).toUpperCase()}${value.slice(1)}${maybe ? "?" : ""}` : "Vul in"}
            </Text>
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
              style={({ pressed }) => [styles.season, on && styles.seasonOn, pressed && { transform: [{ scale: 0.95 }] }]}
            >
              <Icon name={SEASON_ICONS[x]} size={22} color={on ? colors.onInk : colors.muted} weight="regular" />
              <Text style={[type.small, on && { color: colors.onInk }]}>{SEASON_LABELS[x]}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  label: { gap: space.lg },
  rows: { borderTopWidth: 1, borderColor: colors.line },
  row: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: space.sm, borderBottomWidth: 1, borderColor: colors.line },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.thread },
  seasons: { flexDirection: "row", gap: space.sm },
  season: { flex: 1, height: 64, borderRadius: radius.card, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center", gap: 3 },
  seasonOn: { backgroundColor: colors.ink },
});
