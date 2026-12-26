import { useMemo, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import type { FitFeedback } from "@/lib/api";
import { goesWith } from "@/lib/rack";
import { plainName } from "@/lib/names";
import { colors, fonts, PAGE, radius, space, type } from "@/lib/theme";
import type { ClothingItem } from "@/lib/types";
import { Button } from "./Button";
import { Chip } from "./Chip";
import { Cutout } from "./Cutout";
import { Icon } from "./Icon";
import { Sheet } from "./Sheet";

interface Props {
  open: boolean;
  onClose: () => void;
  /** Alles wat er nog bij kan. */
  items: ClothingItem[];
  /** Wat er aan het rek hangt. */
  worn: ClothingItem[];
  /** Wat je er al bij doet. */
  extras: ClothingItem[];
  onToggle: (item: ClothingItem) => void;
  feedback?: FitFeedback;
  /** Er kan niets meer bij. */
  full: boolean;
}

const GROUPS = [
  { key: "all", label: "Alles", from: null },
  { key: "acc", label: "Accessoires", from: ["accessory"] },
  { key: "layer", label: "Lagen", from: ["top", "outerwear"] },
] as const;
const COLS = 3;

/** Lade met alles wat er nog bij kan. Bij elk stuk staat wat de score van je outfit ermee wordt; de beste ligt vooraan. */
export function AddSheet({ open, onClose, items, worn, extras, onToggle, feedback, full }: Props) {
  const { width, height } = useWindowDimensions();
  const [group, setGroup] = useState<(typeof GROUPS)[number]["key"]>("all");
  const score = useMemo(() => new Map(feedback?.adds?.map((a) => [a.id, a.score])), [feedback]);
  const from = GROUPS.find((g) => g.key === group)!.from as readonly string[] | null;
  const list = useMemo(() => {
    const on = new Set(extras.map((i) => i.id));
    // Eerst wat je er echt bij aan zou doen, dan pas een tweede jas of T-shirt.
    const rank = new Map(items.map((i) => [i.id, (goesWith(i, [...worn, ...extras]) ? 200 : 0) + (score.get(i.id) ?? -1)]));
    const rest = items.filter((i) => !on.has(i.id)).sort((a, b) => rank.get(b.id)! - rank.get(a.id)!);
    return [...extras, ...rest].filter((i) => !from || from.includes(i.category ?? ""));
  }, [items, worn, extras, score, from]);
  const both = GROUPS.slice(1).every((g) => [...items, ...extras].some((i) => (g.from as readonly string[]).includes(i.category ?? "")));
  const cell = (width - PAGE * 2 - space.sm * (COLS - 1)) / COLS;

  return (
    <Sheet open={open} onClose={onClose} style={{ height: height * 0.66 }}>
        <View style={styles.head}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={type.display} accessibilityRole="header">
              Nog iets erbij
            </Text>
            <Text style={type.small}>{full ? "Je outfit zit vol. Haal eerst iets weg." : "Het cijfer is je score met dit stuk erbij."}</Text>
          </View>
          {feedback && (
            <View style={styles.now} accessible accessibilityLabel={`Score nu ${feedback.score}`}>
              <Text style={[styles.badgeText, { color: colors.onInk }]}>{feedback.score}</Text>
            </View>
          )}
        </View>
        {both && (
          <View style={styles.chips}>
            {GROUPS.map((g) => (
              <Chip key={g.key} label={g.label} selected={g.key === group} onPress={() => setGroup(g.key)} />
            ))}
          </View>
        )}
        <FlatList
          data={list}
          keyExtractor={(i) => i.id}
          numColumns={COLS}
          columnWrapperStyle={{ gap: space.sm }}
          contentContainerStyle={{ gap: space.md, paddingBottom: space.lg }}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={<Text style={[type.body, styles.none]}>Er hangt verder niets wat erbij kan. Voeg een sjaal, tas of vest toe aan je kast.</Text>}
          renderItem={({ item }) => {
            const on = extras.some((i) => i.id === item.id), s = on ? undefined : score.get(item.id), better = s !== undefined && feedback ? s - feedback.score : 0;
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: on, disabled: full && !on }}
                accessibilityLabel={`${plainName(item)}${on ? ", zit erbij. Tik om weg te halen" : s !== undefined ? `, score wordt ${s}` : ""}`}
                disabled={full && !on}
                onPress={() => onToggle(item)}
                style={({ pressed }) => [{ width: cell, gap: 6 }, full && !on && { opacity: 0.4 }, pressed && { opacity: 0.75 }]}
              >
                <View style={[styles.card, { height: cell * 1.08 }, on && styles.cardOn]}>
                  <Cutout item={item} width={cell - 28} height={cell * 1.08 - 28} />
                  {on ? (
                    <View style={[styles.badge, { backgroundColor: colors.ink }]}>
                      <Icon name="check" size={16} color={colors.onInk} weight="bold" />
                    </View>
                  ) : s !== undefined ? (
                    <View style={[styles.badge, better > 0 ? { backgroundColor: colors.thread } : styles.badgeQuiet]}>
                      <Text style={[styles.badgeText, better > 0 && { color: colors.onInk }]}>{s}</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={[type.small, { color: colors.ink }]} numberOfLines={1}>
                  {plainName(item)}
                </Text>
              </Pressable>
            );
          }}
        />
        <Button label="Klaar" onPress={onClose} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "flex-start", gap: space.md },
  now: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.thread, alignItems: "center", justifyContent: "center" },
  chips: { flexDirection: "row", gap: space.sm },
  none: { color: colors.muted, paddingVertical: space.xl },
  card: { borderRadius: radius.card, backgroundColor: colors.surface, borderWidth: 2, borderColor: "transparent", alignItems: "center", justifyContent: "center" },
  cardOn: { borderColor: colors.ink },
  badge: { position: "absolute", right: 6, bottom: 6, minWidth: 30, height: 30, paddingHorizontal: 6, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  badgeQuiet: { backgroundColor: colors.bg },
  badgeText: { fontFamily: fonts.bodySemi, fontSize: 14, lineHeight: 19, color: colors.ink },
});
