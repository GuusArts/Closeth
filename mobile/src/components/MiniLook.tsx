import { View } from "react-native";
import { hangUp, type Spot } from "@/lib/rack";
import type { ClothingItem } from "@/lib/types";
import { Cutout } from "./Cutout";

/** Midden x, bovenkant, breedte en hoogte van elk stuk, als deel van het vlak. */
const PLACE: Record<Spot, [number, number, number, number]> = {
  top: [0.5, 0.05, 0.56, 0.36],
  bottom: [0.5, 0.4, 0.46, 0.43],
  shoes: [0.5, 0.84, 0.28, 0.13],
  coat: [0.23, 0.1, 0.42, 0.4],
  acc: [0.23, 0.58, 0.24, 0.15],
};

/** Een outfit netjes neergelegd: wat je aanhebt onder elkaar, jas en accessoire ernaast. */
export function MiniLook({ items, width, height }: { items: ClothingItem[]; width: number; height: number }) {
  const { spots } = hangUp(items), aside = Boolean(spots.coat || spots.acc), dress = spots.top?.category === "dress" && !spots.bottom;
  return (
    <View style={{ width, height }} accessible={false} importantForAccessibility="no-hide-descendants">
      {(Object.keys(PLACE) as Spot[]).map((spot) => {
        const item = spots[spot];
        if (!item) return null;
        const main = spot !== "coat" && spot !== "acc", [x0, y, w, h] = PLACE[spot];
        const x = main && aside ? 0.7 : x0, tall = spot === "top" && dress ? 0.74 : h;
        return <Cutout key={item.id} item={item} width={w * width} height={tall * height} align={spot === "shoes" ? "bottom" : "top"} style={{ position: "absolute", left: (x - w / 2) * width, top: y * height }} />;
      })}
    </View>
  );
}
