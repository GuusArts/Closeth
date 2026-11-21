import { Feather } from "@expo/vector-icons";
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
}

/** Toont een afbeelding uit een privé bucket via een (gecachte) signed URL. */
export function ItemImage({ path, bucket = "wardrobe", style, contentFit = "cover", accessibilityLabel }: Props) {
  const url = useSignedUrl(bucket, path);
  if (!path) {
    return (
      <View style={[styles.placeholder, style as object]}>
        <Feather name="image" size={20} color={colors.muted} />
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
