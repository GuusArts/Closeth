import type { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, FadeOut, LinearTransition, ZoomIn, ZoomOut } from "react-native-reanimated";
import { EXTRA_ROW, type RackGrid } from "@/lib/rack";
import { colors, fonts, PAGE, radius, type } from "@/lib/theme";
import type { ClothingItem } from "@/lib/types";
import { Cutout } from "./Cutout";
import { Icon } from "./Icon";

const PLUS = 30;
const TILE = 42;
/** Zoveel ruimte blijft er tussen de draad en wat ernaast staat. */
const GAP = 10;

interface Props {
  grid: RackGrid;
  items: ClothingItem[];
  /** Tik op een stuk. */
  onPress: (item: ClothingItem) => void;
  /** Tik op het plusje tussen de draden; zonder deze functie is de rij alleen om te bekijken. */
  onAdd?: () => void;
  /** Het stuk dat de outfit het meest vooruit helpt. */
  tip?: { item: ClothingItem; score: number; onPress: () => void };
}

/** Alles wat je naast de vijf groepen nog aandoet: een vest, een sjaal, een tas. Om en om rechts en links van de draden. */
export function ExtraRow({ grid, items, onPress, onAdd, tip }: Props) {
  const room = grid.x;
  const middle = onAdd ? undefined : items[0], rest = onAdd ? items : items.slice(1);
  const right = rest.filter((_, i) => i % 2 === 0), left = rest.filter((_, i) => i % 2 === 1);
  // De tip staat zolang er plek voor is: eerst aan beide kanten, daarna alleen links.
  const hint = onAdd && items.length < 2 ? tip : undefined, alone = items.length === 0;
  const tile = (item: ClothingItem) => (
    <Animated.View key={item.id} entering={ZoomIn.springify().damping(12).stiffness(170).mass(1)} exiting={ZoomOut.duration(140)} layout={LinearTransition.springify().damping(18).stiffness(170).mass(1)}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${item.name ?? "Kledingstuk"}, doe je erbij`} onPress={() => onPress(item)} style={({ pressed }) => [styles.tile, pressed && { transform: [{ scale: 0.94 }] }]}>
        <Cutout item={item} width={TILE - 10} height={TILE - 10} />
      </Pressable>
    </Animated.View>
  );
  return (
    <View style={styles.row}>
      {left.length === 0 && (!hint || alone) && (
        <Text style={styles.name} maxFontSizeMultiplier={1.1}>
          Erbij
        </Text>
      )}
      {onAdd && (
        <Pressable accessibilityRole="button" accessibilityLabel="Nog iets erbij" onPress={onAdd} hitSlop={9} style={({ pressed }) => [styles.plus, { left: grid.mid - PLUS / 2 }, pressed && { transform: [{ scale: 0.9 }] }]}>
          <Icon name="add" size={15} color={colors.thread} weight="bold" />
        </Pressable>
      )}
      {middle && <View style={{ position: "absolute", left: grid.mid - TILE / 2 }}>{tile(middle)}</View>}
      {right.length > 0 && <Side width={room}>{right.map(tile)}</Side>}
      {left.length > 0 && (
        <Side width={room} mirror>
          {left.map(tile)}
        </Side>
      )}
      {hint && (
        <Animated.View key={hint.item.id} entering={FadeIn.duration(260)} exiting={FadeOut.duration(120)} style={[styles.tip, { width: room - GAP }]}>
          <Pressable accessibilityRole="button" accessibilityLabel={`${hint.item.name ?? "Dit stuk"} erbij, dan wordt de score ${hint.score}`} onPress={hint.onPress} style={({ pressed }) => [styles.tipLeft, pressed && { opacity: 0.6 }]}>
            {!alone && <Text style={styles.tipScore}>wordt {hint.score}</Text>}
            <Cutout item={hint.item} width={32} height={38} />
          </Pressable>
        </Animated.View>
      )}
      {hint && alone && (
        <Animated.View key={`${hint.item.id}-naam`} entering={FadeIn.duration(260)} exiting={FadeOut.duration(120)} style={[styles.beside, { left: grid.x + grid.col + GAP }]}>
          <Pressable accessible={false} onPress={hint.onPress} style={({ pressed }) => pressed && { opacity: 0.6 }}>
            <Text style={styles.tipName} numberOfLines={1}>
              {hint.item.name ?? "Dit stuk"}
            </Text>
            <Text style={styles.tipScore} numberOfLines={1}>
              maakt er {hint.score} van
            </Text>
          </Pressable>
        </Animated.View>
      )}
      {onAdd && !hint && alone && (
        <Pressable accessible={false} onPress={onAdd} style={[styles.beside, { left: grid.x + grid.col + GAP }]}>
          <Text style={type.small}>sjaal, tas of vest</Text>
        </Pressable>
      )}
    </View>
  );
}

/** De stukken naast de draad; past het niet, dan schuift het. Links gespiegeld: daar begint de rij ook bij de draad. */
function Side({ width, mirror, children }: { width: number; mirror?: boolean; children: ReactNode[] }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={[styles.side, { width }, mirror ? [styles.mirror, { left: 0 }] : { right: 0 }]} contentContainerStyle={styles.content}>
      {mirror ? children.map((child, i) => <View key={i} style={styles.mirror}>{child}</View>) : children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { height: EXTRA_ROW, justifyContent: "center" },
  name: { paddingLeft: PAGE, fontFamily: fonts.bodySemi, fontSize: 14, lineHeight: 19, color: colors.ink },
  plus: { position: "absolute", width: PLUS, height: PLUS, borderRadius: PLUS / 2, borderWidth: 2.5, borderColor: colors.thread, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center", zIndex: 1 },
  side: { position: "absolute", top: 0, height: EXTRA_ROW, flexGrow: 0 },
  mirror: { transform: [{ scaleX: -1 }] },
  content: { alignItems: "center", gap: 6, paddingLeft: GAP, paddingRight: PAGE },
  tile: { width: TILE, height: TILE, borderRadius: radius.sm, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
  tip: { position: "absolute", left: 0, alignItems: "flex-end" },
  tipLeft: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 8, minHeight: 44, minWidth: 44 },
  beside: { position: "absolute", right: 12, minHeight: 44, justifyContent: "center" },
  tipName: { fontFamily: fonts.bodyMedium, fontSize: 14, lineHeight: 18, color: colors.ink },
  tipScore: { fontFamily: fonts.body, fontSize: 13, lineHeight: 17, color: colors.muted },
});
