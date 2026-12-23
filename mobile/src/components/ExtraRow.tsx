import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, FadeOut, LinearTransition, ZoomIn, ZoomOut } from "react-native-reanimated";
import { EXTRA_ROW } from "@/lib/rack";
import { colors, fonts, PAGE, radius, type } from "@/lib/theme";
import type { ClothingItem } from "@/lib/types";
import { Cutout } from "./Cutout";
import { Icon } from "./Icon";

const PLUS = 30;
const TILE = 42;

interface Props {
  /** Hier loopt de draad: het plusje zit erop. */
  x: number;
  items: ClothingItem[];
  /** Tik op een stuk. */
  onPress: (item: ClothingItem) => void;
  /** Tik op het plusje; zonder deze functie is de rij alleen om te bekijken. */
  onAdd?: () => void;
  /** Het stuk dat de outfit het meest vooruit helpt. */
  tip?: { item: ClothingItem; score: number; onPress: () => void };
}

/** Alles wat je naast de vijf groepen nog aandoet: een vest, een sjaal, een tas. */
export function ExtraRow({ x, items, onPress, onAdd, tip }: Props) {
  return (
    <View style={styles.row}>
      <Text style={styles.name} maxFontSizeMultiplier={1.1}>
        Erbij
      </Text>
      {onAdd && (
        <Pressable accessibilityRole="button" accessibilityLabel="Nog iets erbij" onPress={onAdd} hitSlop={9} style={({ pressed }) => [styles.plus, { left: x - PLUS / 2 }, pressed && { transform: [{ scale: 0.9 }] }]}>
          <Icon name="add" size={15} color={colors.thread} weight="bold" />
        </Pressable>
      )}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ position: "absolute", left: x + (onAdd ? PLUS / 2 + 4 : 14), right: 0, height: EXTRA_ROW }} contentContainerStyle={styles.content}>
        {items.map((item) => (
          <Animated.View key={item.id} entering={ZoomIn.springify().damping(12).stiffness(170).mass(1)} exiting={ZoomOut.duration(140)} layout={LinearTransition.springify().damping(18).stiffness(170).mass(1)}>
            <Pressable accessibilityRole="button" accessibilityLabel={`${item.name ?? "Kledingstuk"}, doe je erbij`} onPress={() => onPress(item)} style={({ pressed }) => [styles.tile, pressed && { transform: [{ scale: 0.94 }] }]}>
              <Cutout item={item} width={TILE - 10} height={TILE - 10} />
            </Pressable>
          </Animated.View>
        ))}
        {onAdd && tip && items.length < 3 && (
          <Animated.View key={tip.item.id} entering={FadeIn.duration(260)} exiting={FadeOut.duration(120)}>
            <Pressable accessibilityRole="button" accessibilityLabel={`${tip.item.name ?? "Dit stuk"} erbij, dan wordt de score ${tip.score}`} onPress={tip.onPress} style={({ pressed }) => [styles.tip, pressed && { opacity: 0.6 }]}>
              <Cutout item={tip.item} width={30} height={36} />
              <View style={{ flexShrink: 1 }}>
                <Text style={styles.tipName} numberOfLines={1}>
                  {tip.item.name ?? "Dit stuk"}
                </Text>
                <Text style={styles.tipScore}>maakt er {tip.score} van</Text>
              </View>
            </Pressable>
          </Animated.View>
        )}
        {onAdd && !tip && items.length === 0 && (
          <Pressable accessible={false} onPress={onAdd} style={styles.tip}>
            <Text style={type.small}>een sjaal, tas of vest</Text>
          </Pressable>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { height: EXTRA_ROW, justifyContent: "center" },
  name: { paddingLeft: PAGE, fontFamily: fonts.bodySemi, fontSize: 14, lineHeight: 19, color: colors.ink },
  plus: { position: "absolute", width: PLUS, height: PLUS, borderRadius: PLUS / 2, borderWidth: 2.5, borderColor: colors.thread, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center", zIndex: 1 },
  content: { alignItems: "center", gap: 6, paddingLeft: 6, paddingRight: PAGE },
  tile: { width: TILE, height: TILE, borderRadius: radius.sm, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
  tip: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44, maxWidth: 170 },
  tipName: { fontFamily: fonts.bodyMedium, fontSize: 14, lineHeight: 18, color: colors.ink },
  tipScore: { fontFamily: fonts.body, fontSize: 13, lineHeight: 17, color: colors.muted },
});
