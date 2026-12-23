import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, FadeOut, LinearTransition, ZoomIn, ZoomOut } from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { BUTTON_ROW } from "@/lib/rack";
import { colors, PAGE, type } from "@/lib/theme";
import type { ClothingItem } from "@/lib/types";
import { Cutout } from "./Cutout";
import { Icon } from "./Icon";

const SIZE = 56;
const GAP = 14;
/** Hier komt de draad van het rek de knopenrij binnen. */
export const ROW_START = { x: PAGE + SIZE / 2, y: BUTTON_ROW / 2 };

interface Props {
  items: ClothingItem[];
  /** Tik op een knoop. */
  onPress: (item: ClothingItem) => void;
  /** Tik op de lege knoop; zonder deze functie is de rij alleen om te bekijken. */
  onAdd?: () => void;
  /** Het stuk dat de outfit het meest vooruit helpt. */
  tip?: { item: ClothingItem; score: number; onPress: () => void };
}

/** Wat er bij de vijf vaste stukken komt, is als knoop aan de rode draad genaaid. Er past altijd nog een knoop bij. */
export function ButtonRow({ items, onPress, onAdd, tip }: Props) {
  const line = (items.length - (onAdd ? 0 : 1)) * (SIZE + GAP);
  const dash = `M0 2H${Math.max(0, line)}`;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.row} contentContainerStyle={styles.content}>
      {line > 0 && (
        <Svg width={line} height={4} style={styles.line} accessible={false}>
          <Path d={dash} stroke={colors.accent} strokeWidth={3.5} strokeDasharray="9 7" strokeLinecap="round" />
        </Svg>
      )}
      {items.map((item) => (
        <Animated.View key={item.id} entering={ZoomIn.springify().damping(11)} exiting={ZoomOut.duration(160)} layout={LinearTransition.springify().damping(16)}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${item.name ?? "Kledingstuk"}, zit aan de draad`} onPress={() => onPress(item)} style={({ pressed }) => [styles.button, pressed && { transform: [{ scale: 0.95 }] }]}>
          <View style={styles.rim} />
          <Cutout item={item} width={SIZE - 20} height={SIZE - 20} />
        </Pressable>
        </Animated.View>
      ))}
      {onAdd && (
        <Pressable accessibilityRole="button" accessibilityLabel="Naai er nog een stuk bij" onPress={onAdd} style={({ pressed }) => [styles.empty, pressed && { opacity: 0.7 }]}>
          <Icon name="add" size={24} color={colors.onInk} weight="regular" />
        </Pressable>
      )}
      {onAdd && tip && (
        <Animated.View key={tip.item.id} entering={FadeIn.duration(260)} exiting={FadeOut.duration(120)}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${tip.item.name ?? "Dit stuk"} erbij, dan wordt de score ${tip.score}`} onPress={tip.onPress} style={({ pressed }) => [styles.tip, pressed && { opacity: 0.7 }]}>
          <Cutout item={tip.item} width={36} height={40} />
          <View>
            <Text style={styles.tipName} numberOfLines={1}>
              {tip.item.name ?? "dit stuk"}
            </Text>
            <Text style={styles.tipScore}>erbij? dan {tip.score}</Text>
          </View>
        </Pressable>
        </Animated.View>
      )}
      {onAdd && !tip && items.length === 0 && (
        <Pressable accessible={false} onPress={onAdd} style={styles.tip}>
          <Text style={styles.tipName}>Naai er iets bij</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { height: BUTTON_ROW, flexGrow: 0 },
  content: { alignItems: "center", gap: GAP, paddingHorizontal: PAGE },
  line: { position: "absolute", left: PAGE + SIZE / 2, top: BUTTON_ROW / 2 - 2 },
  button: { width: SIZE, height: SIZE, borderRadius: SIZE / 2, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center" },
  rim: { position: "absolute", left: 4, top: 4, right: 4, bottom: 4, borderRadius: SIZE / 2, borderWidth: 1.5, borderColor: colors.line },
  empty: {
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: colors.onPrimaryMuted,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  tip: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48 },
  tipName: { ...type.h3, lineHeight: 19, maxWidth: 180, color: colors.onInk },
  tipScore: { ...type.eyebrow, color: colors.onPrimaryMuted },
});
