import { View } from "react-native";
import type { ClothingItem } from "@/lib/types";
import { Cutout } from "./Cutout";

/** Plek van elk stuk als je de outfit plat neerlegt: midden x, bovenkant, breedte en hoogte als deel van het vlak. */
const PLACE: Record<string, [number, number, number, number]> = {
  bottom: [0.5, 0.45, 0.5, 0.46],
  dress: [0.5, 0.15, 0.6, 0.6],
  top: [0.5, 0.17, 0.62, 0.33],
  outerwear: [0.5, 0.15, 0.7, 0.37],
  shoes: [0.5, 0.88, 0.3, 0.1],
  accessory: [0.5, 0.03, 0.26, 0.11],
};
const ORDER = Object.keys(PLACE);

/** De outfit plat, op de plek waar hij straks in 3D staat. Overbrugt de seconden dat er genaaid wordt. */
export function FlatLook({ items, width, height }: { items: ClothingItem[]; width: number; height: number }) {
  const shown = items.filter((i) => i.category && PLACE[i.category]).sort((a, b) => ORDER.indexOf(a.category!) - ORDER.indexOf(b.category!));
  return (
    <View style={{ width, height }} accessible={false} importantForAccessibility="no-hide-descendants">
      {shown.map((item) => {
        const [x, y, w, h] = PLACE[item.category!];
        return <Cutout key={item.id} item={item} width={w * width} height={h * height} style={{ position: "absolute", left: (x - w / 2) * width, top: y * height }} />;
      })}
    </View>
  );
}
