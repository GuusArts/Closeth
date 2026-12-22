import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { formatPrice } from "@/lib/api";
import { colors, fonts, radius, space, type } from "@/lib/theme";
import type { ClothingItem } from "@/lib/types";
import { ItemImage } from "./ItemImage";
import { ShopBadge } from "./ShopBadge";

export const SHOP_CARD_WIDTH = 168;

/** Productkaart voor een online winkelsuggestie; tik = productdetail met passende outfits. */
export function ShopCard({ item, width = SHOP_CARD_WIDTH }: { item: ClothingItem; width?: number }) {
  const price = formatPrice(item);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[item.name, price].filter(Boolean).join(", ")}
      onPress={() => router.push({ pathname: "/shop/[id]", params: { id: item.id } })}
      style={({ pressed }) => [{ width }, pressed && { opacity: 0.9 }]}
    >
      <View style={[styles.imageWrap, { height: width * (4 / 3) }]}>
        <ItemImage path={item.image_path} color={item.primary_color} style={StyleSheet.absoluteFill} contentFit="cover" />
        <View style={styles.badge}>
          <ShopBadge source={item.shop_source} onImage compact={!item.shop_source} />
        </View>
      </View>
      <View style={styles.meta}>
        <Text style={type.bodyMedium} numberOfLines={1}>
          {item.name ?? "Kledingstuk"}
        </Text>
        {item.shop_title ? (
          <Text style={type.small} numberOfLines={1}>
            {item.shop_title}
          </Text>
        ) : null}
        {price ? <Text style={styles.price}>{price}</Text> : null}
      </View>
    </Pressable>
  );
}

/** Grijze placeholderkaart terwijl suggesties laden. */
export function ShopCardSkeleton({ width = SHOP_CARD_WIDTH }: { width?: number }) {
  return (
    <View style={{ width }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[styles.imageWrap, { height: width * (4 / 3) }]} />
      <View style={styles.meta}>
        <View style={[styles.bar, { width: "80%" }]} />
        <View style={[styles.bar, { width: "50%" }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  imageWrap: { borderRadius: radius.card, overflow: "hidden", backgroundColor: colors.surfaceAlt },
  badge: { position: "absolute", left: space.sm, top: space.sm, right: space.sm },
  meta: { gap: 2, marginTop: space.sm, paddingHorizontal: 2 },
  price: { fontFamily: fonts.bodySemi, fontSize: 13, color: colors.ink, marginTop: 2 },
  bar: { height: 10, borderRadius: 5, backgroundColor: colors.surfaceAlt, marginTop: 6 },
});
