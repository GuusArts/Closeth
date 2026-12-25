import { Image, type ImageStyle } from "expo-image";
import { StyleSheet, View, type StyleProp } from "react-native";
import { useSignedUrl, type Bucket } from "@/lib/storage";
import { colors } from "@/lib/theme";

interface Props {
  path: string | null | undefined;
  bucket?: Bucket;
  style?: StyleProp<ImageStyle>;
  contentFit?: "cover" | "contain";
  accessibilityLabel?: string;
  /** Kleur van het lapje stof als er geen foto is (bv. winkelsuggestie zonder productfoto). */
  color?: string | null;
  /** Kwartslagen met de klok mee; dan zijn breedte en hoogte van het vak nodig. */
  turn?: { by: number; width: number; height: number };
}

/** Toont een afbeelding uit een privé bucket via een (gecachte) signed URL. */
export function ItemImage({ path, bucket = "wardrobe", style, contentFit = "cover", accessibilityLabel, color, turn }: Props) {
  const url = useSignedUrl(bucket, path);
  if (!path) {
    return (
      <View style={[styles.placeholder, style as object]}>
        <View style={[styles.swatch, { backgroundColor: fabric(color) }]} />
      </View>
    );
  }
  return (
    <Image
      // cacheKey = pad: de signed URL wisselt, het bestand niet.
      source={url ? { uri: url, cacheKey: `${bucket}/${path}` } : undefined}
      style={[styles.image, style, turn && turn.by % 4 !== 0 && turned(turn)]}
      contentFit={contentFit}
      transition={150}
      accessibilityLabel={accessibilityLabel}
    />
  );
}

/** Een gedraaid beeld krijgt eerst het vak op zijn kant, zodat het na het draaien precies past. */
function turned({ by, width, height }: { by: number; width: number; height: number }): ImageStyle {
  const flat = by % 2 === 1, w = flat ? height : width, h = flat ? width : height;
  return { position: "absolute", width: w, height: h, left: (width - w) / 2, top: (height - h) / 2, transform: [{ rotate: `${by * 90}deg` }] };
}

const FABRIC: [RegExp, string][] = [
  [/zwart/, "#2A2A2C"], [/navy|donkerblauw/, "#2C3B57"], [/denim|jeans/, "#4F6B93"], [/blauw/, "#5B7FAE"], [/wit/, "#FFFFFF"],
  [/ecru|cr[eè]me|beige|zand/, "#E4D6BC"], [/camel|cognac/, "#BF8D58"], [/bruin/, "#7A553B"], [/olijf|kaki/, "#7C7B4C"],
  [/groen/, "#5F8268"], [/bordeaux/, "#7A2F3C"], [/rood/, "#B8423C"], [/roze/, "#DFA3B2"], [/paars|lila/, "#80608F"],
  [/oranje/, "#D27F45"], [/geel|oker/, "#DDB24E"], [/goud/, "#C9A65A"], [/zilver|grijs/, "#A3A4A6"],
];
const fabric = (name?: string | null) => FABRIC.find(([re]) => re.test((name ?? "").toLowerCase()))?.[1] ?? colors.muted;

const styles = StyleSheet.create({
  image: { backgroundColor: colors.surfaceAlt },
  placeholder: { backgroundColor: colors.surfaceAlt, alignItems: "center", justifyContent: "center" },
  // Stoflapje: laat de kleur zien zonder te doen alsof het een kledingstuk is.
  swatch: { width: "56%", aspectRatio: 1, maxHeight: "70%", borderRadius: 8 },
});
