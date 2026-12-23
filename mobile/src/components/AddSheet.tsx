import { useMemo, useState } from "react";
import { FlatList, Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { FitFeedback } from "@/lib/api";
import { goesWith } from "@/lib/rack";
import { colors, fonts, PAGE, radius, space, type } from "@/lib/theme";
import type { ClothingItem } from "@/lib/types";
import { Button } from "./Button";
import { Chip } from "./Chip";
import { Cutout } from "./Cutout";
import { Icon } from "./Icon";

interface Props {
  open: boolean;
  onClose: () => void;
  /** Alles wat er nog bij kan. */
  items: ClothingItem[];
  /** Wat er aan het rek hangt. */
  worn: ClothingItem[];
  /** Wat er al aan de draad zit. */
  sewn: ClothingItem[];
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
export function AddSheet({ open, onClose, items, worn, sewn, onToggle, feedback, full }: Props) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [group, setGroup] = useState<(typeof GROUPS)[number]["key"]>("all");
  const score = useMemo(() => new Map(feedback?.adds?.map((a) => [a.id, a.score])), [feedback]);
  const from = GROUPS.find((g) => g.key === group)!.from as readonly string[] | null;
  const list = useMemo(() => {
    const on = new Set(sewn.map((i) => i.id));
    // Eerst wat je er echt bij aan zou doen, dan pas een tweede jas of T-shirt.
    const rank = new Map(items.map((i) => [i.id, (goesWith(i, [...worn, ...sewn]) ? 200 : 0) + (score.get(i.id) ?? -1)]));
    const rest = items.filter((i) => !on.has(i.id)).sort((a, b) => rank.get(b.id)! - rank.get(a.id)!);
    return [...sewn, ...rest].filter((i) => !from || from.includes(i.category ?? ""));
  }, [items, worn, sewn, score, from]);
  const both = GROUPS.slice(1).every((g) => [...items, ...sewn].some((i) => (g.from as readonly string[]).includes(i.category ?? "")));
  const cell = (width - PAGE * 2 - space.sm * (COLS - 1)) / COLS;

  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable accessibilityRole="button" accessibilityLabel="Lade dicht" style={{ flex: 1 }} onPress={onClose} />
      <View style={[styles.sheet, { height: height * 0.66, paddingBottom: insets.bottom + space.md }]}>
        <View style={styles.head}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={type.display} accessibilityRole="header">
              Naai er iets bij
            </Text>
            <Text style={type.small}>{full ? "Je outfit zit vol. Haal eerst iets weg." : "Het cijfer is je score met dit stuk erbij."}</Text>
          </View>
          {feedback && (
            <Text style={styles.now} accessibilityLabel={`Score nu ${feedback.score}`}>
              nu {feedback.score}
            </Text>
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
            const on = sewn.some((i) => i.id === item.id), s = on ? undefined : score.get(item.id), better = s !== undefined && feedback ? s - feedback.score : 0;
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: on, disabled: full && !on }}
                accessibilityLabel={`${item.name ?? "Kledingstuk"}${on ? ", zit erbij. Tik om weg te halen" : s !== undefined ? `, score wordt ${s}` : ""}`}
                disabled={full && !on}
                onPress={() => onToggle(item)}
                style={({ pressed }) => [{ width: cell, gap: 6 }, full && !on && { opacity: 0.4 }, pressed && { opacity: 0.75 }]}
              >
                <View style={[styles.card, { height: cell * 1.08 }, on && styles.cardOn]}>
                  <Cutout item={item} width={cell - 28} height={cell * 1.08 - 28} />
                  {on ? (
                    <View style={[styles.badge, { backgroundColor: colors.primary }]}>
                      <Icon name="check" size={16} color={colors.onInk} weight="bold" />
                    </View>
                  ) : s !== undefined ? (
                    <View style={[styles.badge, better > 0 ? { backgroundColor: colors.primary } : styles.badgeQuiet]}>
                      <Text style={[styles.badgeText, better > 0 && { color: colors.onInk }]}>{s}</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={[type.small, { color: colors.ink }]} numberOfLines={1}>
                  {item.name ?? "Kledingstuk"}
                </Text>
              </Pressable>
            );
          }}
        />
        <Button label="Klaar" onPress={onClose} />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: { backgroundColor: colors.bg, borderTopLeftRadius: radius.hero, borderTopRightRadius: radius.hero, paddingHorizontal: PAGE, paddingTop: space.xl, gap: space.md },
  head: { flexDirection: "row", alignItems: "flex-start", gap: space.md },
  now: { fontFamily: fonts.mono, fontSize: 14, lineHeight: 32, color: colors.ink },
  chips: { flexDirection: "row", gap: space.sm },
  none: { color: colors.muted, paddingVertical: space.xl },
  card: { borderRadius: radius.input, backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.surface, alignItems: "center", justifyContent: "center" },
  cardOn: { borderColor: colors.primary },
  badge: { position: "absolute", right: 6, bottom: 6, minWidth: 34, height: 28, paddingHorizontal: 7, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  badgeQuiet: { backgroundColor: colors.surfaceAlt },
  badgeText: { fontFamily: fonts.monoMedium, fontSize: 15, color: colors.ink },
});
