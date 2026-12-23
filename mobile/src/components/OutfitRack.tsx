import { router } from "expo-router";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { BUTTON_ROW, hangUp, type Frame, rackFrames, type Spot, SPOTS } from "@/lib/rack";
import { colors, space } from "@/lib/theme";
import type { ClothingItem } from "@/lib/types";
import { useFit } from "@/lib/useFit";
import { ButtonRow } from "./ButtonRow";
import { Cutout } from "./Cutout";
import { Hanger } from "./Hanger";
import { RackThread } from "./RackThread";
import { fitWord, ScoreTag } from "./ScoreTag";

const KIND = { coat: "shoulders", top: "shoulders", acc: "hook", bottom: "clips" } as const;
const BODY: Record<Spot, number> = { coat: 24, top: 24, acc: 32, bottom: 30, shoes: 0 };

/** Een bewaarde outfit aan het rek: dezelfde plekken, draad en score als op het beginscherm, maar dan stil. */
export function OutfitRack({ items, outfitId, top }: { items: ClothingItem[]; outfitId: string; top: number }) {
  const { width, height: screen } = useWindowDimensions();
  const { feedback, loading } = useFit(items.map((i) => i.id), outfitId);
  const { spots, extras } = hangUp(items);
  const height = Math.min(480, Math.max(384, screen * 0.52));
  const frames = rackFrames(width, height);
  const pieces = SPOTS.flatMap((spot) => (spots[spot] ? [{ spot, item: spots[spot] }] : []));
  // Zonder jas hangt het bovenstuk in het midden, zonder broek (jurk) blijft rechts leeg.
  if (!spots.coat) frames.top = { ...frames.top, x: 0, width: width * 0.62 };
  const open = (item: ClothingItem) =>
    router.push(item.owned === false ? { pathname: "/shop/[id]", params: { id: item.id } } : { pathname: "/item/[id]", params: { id: item.id } });

  return (
    <View style={{ paddingTop: top }}>
      <View style={{ height: height + (extras.length ? BUTTON_ROW : 0), marginBottom: space.lg }}>
        <View style={styles.rod} />
        <View style={[styles.rod, { top: frames.bottom.y }]} />
        {spots.shoes && <View style={[styles.shelf, { top: height - 9, width: width / 2 }]} />}
        {pieces.map(({ spot, item }) => (
          <Hung key={spot} spot={spot} item={item} frame={frames[spot]} onPress={() => open(item)} />
        ))}
        {extras.length > 0 && (
          <View style={{ position: "absolute", left: 0, right: 0, top: height }}>
            <ButtonRow items={extras} onPress={open} />
          </View>
        )}
        <RackThread frames={frames} pieces={pieces} width={width} height={height} pairs={feedback?.pairs} onward={extras.length > 0} />
        {items.length >= 2 && (
          <View style={{ position: "absolute", left: width / 2 - 43, top: frames.bottom.y - 6 }}>
            <ScoreTag score={feedback?.score} word={feedback ? fitWord(feedback.score) : loading ? "even passen" : "geen foto"} />
          </View>
        )}
      </View>
    </View>
  );
}

function Hung({ spot, item, frame, onPress }: { spot: Spot; item: ClothingItem; frame: Frame; onPress: () => void }) {
  const w = frame.width * 0.84;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={item.name ?? "Kledingstuk"}
      onPress={onPress}
      style={{ position: "absolute", left: frame.x, top: frame.y, width: frame.width, height: frame.height, alignItems: "center" }}
    >
      {spot !== "shoes" && (
        <View style={styles.hanger}>
          <Hanger kind={KIND[spot]} width={w * 0.66} />
        </View>
      )}
      <Cutout item={item} width={spot === "acc" ? w * 0.8 : w} height={frame.height - BODY[spot] - 10} align={spot === "shoes" ? "bottom" : "top"} style={{ marginTop: BODY[spot] }} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  rod: { position: "absolute", left: 0, right: 0, top: 0, height: 5, backgroundColor: colors.wood },
  shelf: { position: "absolute", left: 0, height: 10, backgroundColor: colors.primaryDeep },
  hanger: { position: "absolute", top: 1, left: 0, right: 0, alignItems: "center" },
});
