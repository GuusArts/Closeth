import { Image } from "expo-image";
import { useState } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useSignedUrl } from "@/lib/storage";
import type { ClothingItem } from "@/lib/types";
import { ItemImage } from "./ItemImage";

interface Props {
  item: ClothingItem;
  width: number;
  height: number;
  /** Waar het stuk tegenaan zit: bovenaan (hanger) of onderaan (plank). */
  align?: "top" | "center" | "bottom";
  /** Niet meteen in beeld: eerst de andere foto's ophalen. */
  later?: boolean;
  /** De uitsnede staat er, of komt niet meer. */
  onShown?: () => void;
  style?: StyleProp<ViewStyle>;
}

/** Je eigen kledingstuk, uitgeknipt. Lukte dat niet, dan de foto zelf met ronde hoeken. */
export function Cutout({ item, width, height, align = "center", later, onShown, style }: Props) {
  const url = useSignedUrl("wardrobe", item.cutout_path);
  const uri = url && item.cutout_path ? url : undefined, next = uri ? { uri, cacheKey: `wardrobe/${item.cutout_path}/${item.fit_version ?? 0}` } : undefined;
  // Is er net opnieuw geknipt, dan blijft de vorige uitsnede staan tot de nieuwe er is.
  const [last, setLast] = useState({ id: item.id, source: next });
  if (next && (last.id !== item.id || last.source?.uri !== next.uri)) setLast({ id: item.id, source: next });
  const source = next ?? (last.id === item.id ? last.source : undefined);
  const justify = align === "top" ? "flex-start" : align === "bottom" ? "flex-end" : "center";
  if (item.cutout_path) {
    return (
      <View style={[{ width, height }, style]}>
        <Image
          source={source}
          style={{ width, height }}
          contentFit="contain"
          contentPosition={align === "center" ? "center" : align}
          transition={150}
          priority={later ? "low" : "high"}
          onLoad={onShown}
          onError={onShown}
          accessible={false}
        />
      </View>
    );
  }
  const h = Math.min(height, width * 1.2), w = h * 0.8;
  return (
    <View style={[{ width, height, alignItems: "center", justifyContent: justify }, style]}>
      <ItemImage path={item.image_path} color={item.primary_color} style={[styles.print, { width: w, height: h }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  print: { borderRadius: 6 },
});
