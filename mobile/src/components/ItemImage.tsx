import { Image, type ImageStyle } from "expo-image";
import { StyleSheet, View, type StyleProp } from "react-native";
import { CATEGORY_ICONS } from "@/lib/icons";
import { useSignedUrl, type Bucket } from "@/lib/storage";
import type { Category } from "@/lib/taxonomy";
import { colors } from "@/lib/theme";
import { Icon } from "./Icon";

interface Props {
  path: string | null | undefined;
  bucket?: Bucket;
  style?: StyleProp<ImageStyle>;
  contentFit?: "cover" | "contain";
  accessibilityLabel?: string;
  /** Voor het placeholder-icoon als er geen foto is (bv. winkelsuggestie zonder productfoto). */
  category?: Category | null;
}

/** Toont een afbeelding uit een privé bucket via een (gecachte) signed URL. */
export function ItemImage({ path, bucket = "wardrobe", style, contentFit = "cover", accessibilityLabel, category }: Props) {
  const url = useSignedUrl(bucket, path);
  if (!path) {
    return (
      <View style={[styles.placeholder, style as object]}>
        <Icon name={category ? CATEGORY_ICONS[category] : "wardrobe"} size={26} color={colors.muted} weight="thin" />
      </View>
    );
  }
  return (
    <Image
      // cacheKey = pad: de signed URL wisselt, het bestand niet.
      source={url ? { uri: url, cacheKey: `${bucket}/${path}` } : undefined}
      style={[styles.image, style]}
      contentFit={contentFit}
      transition={150}
      accessibilityLabel={accessibilityLabel}
    />
  );
}

const styles = StyleSheet.create({
  image: { backgroundColor: colors.surfaceAlt },
  placeholder: { backgroundColor: colors.surfaceAlt, alignItems: "center", justifyContent: "center" },
});
