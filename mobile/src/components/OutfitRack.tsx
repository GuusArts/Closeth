import { router } from "expo-router";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { Alert } from "@/lib/alert";
import { formatPrice } from "@/lib/api";
import { EXTRA_ROW, GROUPS, hangUp, LABELS, rackGrid, SPOTS } from "@/lib/rack";
import { colors, fonts, PAGE, space, type } from "@/lib/theme";
import type { ClothingItem } from "@/lib/types";
import { useFit } from "@/lib/useFit";
import { Cutout } from "./Cutout";
import { ExtraRow } from "./ExtraRow";
import { Hanger } from "./Hanger";
import { Icon } from "./Icon";
import { RackThread } from "./RackThread";
import { BODY_TOP, HANGER } from "./Rail";
import { fitWord, SCORE_DOT, ScoreDot } from "./ScoreDot";

/** Een bewaarde outfit aan het rek: dezelfde groepen, draad en score als op het beginscherm, met ernaast wat het is. */
export function OutfitRack({ items, outfitId }: { items: ClothingItem[]; outfitId: string }) {
  const { width } = useWindowDimensions();
  const { feedback, loading } = useFit(items.map((i) => i.id), outfitId);
  const { spots, extras } = hangUp(items);
  const full = rackGrid(width, 520), worn = SPOTS.filter((spot) => spots[spot]);
  // Alleen de groepen die meedoen krijgen een rij; de baan schuift naar links zodat de namen passen.
  let y = 0;
  const rows = { ...full.rows };
  for (const spot of worn) {
    rows[spot] = { y, height: full.rows[spot].height };
    y += full.rows[spot].height;
  }
  const grid = { ...full, x: LABELS + 18, rows, height: y };
  const pieces = worn.map((spot) => ({ spot, item: spots[spot]! }));
  const open = (item: ClothingItem) =>
    router.push(item.owned === false ? { pathname: "/shop/[id]", params: { id: item.id } } : { pathname: "/item/[id]", params: { id: item.id } });
  const under = extras.length ? EXTRA_ROW : 0;

  return (
    <View>
      <View style={[styles.lane, { left: grid.x, width: grid.col, height: grid.height }]} />
      {pieces.map(({ spot, item }) => {
        const { label, hang } = GROUPS[spot], { height } = grid.rows[spot];
        return (
          <Pressable key={spot} accessibilityRole="button" accessibilityLabel={`${label}: ${item.name ?? "kledingstuk"}`} onPress={() => open(item)} style={({ pressed }) => [styles.row, { height }, pressed && { opacity: 0.7 }]}>
            <Text style={styles.label} maxFontSizeMultiplier={1.1}>
              {label}
            </Text>
            <View style={{ position: "absolute", left: grid.x, top: 0, width: grid.col, height, alignItems: "center" }}>
              {hang !== "shelf" && (
                <View style={{ position: "absolute", top: 0 }}>
                  <Hanger kind={hang} width={grid.col * HANGER[hang]} />
                </View>
              )}
              <Cutout item={item} width={grid.col * 0.94} height={height - BODY_TOP[hang] - (hang === "shelf" ? 1 : 8)} align={hang === "shelf" ? "bottom" : "top"} style={{ marginTop: BODY_TOP[hang] }} />
            </View>
            <View style={[styles.what, { left: grid.x + grid.col + space.md }]}>
              <View style={{ flex: 1 }}>
                <Text style={[type.bodyMedium, { fontSize: 14, lineHeight: 19 }]} numberOfLines={2}>
                  {item.name ?? "Kledingstuk"}
                </Text>
                {item.owned === false && (
                  <Text style={type.small} numberOfLines={1}>
                    {[item.shop_source ?? "uit de winkel", formatPrice(item)].filter(Boolean).join(", ")}
                  </Text>
                )}
              </View>
              <Icon name="forward" size={14} color={colors.muted} weight="bold" />
            </View>
          </Pressable>
        );
      })}
      <View style={styles.floor} />
      <RackThread grid={grid} width={width} pieces={pieces} pairs={feedback?.pairs} tail={under + 14} />
      {extras.length > 0 && <ExtraRow x={grid.x} items={extras} onPress={open} />}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={feedback ? `Score ${feedback.score}. ${feedback.text}` : "Score"}
        onPress={() => feedback && Alert.alert(feedback.verdict, feedback.text)}
        style={[styles.score, { paddingLeft: grid.x - SCORE_DOT / 2 }]}
      >
        <ScoreDot score={feedback?.score} />
        <Text style={[type.h2, { flex: 1 }]}>{feedback ? fitWord(feedback.score) : loading ? "Even passen" : "Nog geen score"}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  lane: { position: "absolute", top: 0, backgroundColor: colors.surface },
  row: { borderTopWidth: 1, borderColor: colors.ink },
  label: { position: "absolute", left: PAGE, top: 10, fontFamily: fonts.bodySemi, fontSize: 14, lineHeight: 19, color: colors.ink },
  what: { position: "absolute", right: PAGE, top: 0, bottom: 0, flexDirection: "row", alignItems: "center", gap: 4 },
  floor: { height: 1, backgroundColor: colors.ink },
  score: { flexDirection: "row", alignItems: "center", gap: space.md, paddingTop: 13, paddingRight: PAGE },
});
