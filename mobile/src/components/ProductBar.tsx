import { Image } from "expo-image";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { FadeInDown, ZoomIn } from "react-native-reanimated";
import { formatPrice } from "@/lib/api";
import { click } from "@/lib/feel";
import type { Product } from "@/lib/product";
import { colors, fonts, radius, space, type } from "@/lib/theme";
import { Icon } from "./Icon";

interface Props {
  product: Product;
  /** true: heb ik al; false: eerst op proef. */
  onHang: (owned: boolean) => void;
  /** Net opgehangen, en waar. */
  hung?: boolean | null;
}

/** Een gevonden product met de enige twee dingen die je ermee wilt: proeven of ophangen. */
export function ProductBar({ product, onHang, hung }: Props) {
  const price = formatPrice({ price: product.price ?? null, currency: product.currency ?? null });
  return (
    <Animated.View entering={FadeInDown.springify().damping(18)} style={{ gap: space.md }}>
      <View style={styles.row}>
        <Image source={{ uri: product.images[0] }} style={styles.image} contentFit="cover" transition={150} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={type.h3} numberOfLines={2}>
            {product.title}
          </Text>
          <Text style={type.small} numberOfLines={1}>
            {[product.brand, product.source].filter((v, i, all) => v && all.indexOf(v) === i).join(", ")}
          </Text>
          {price && <Text style={styles.price}>{price}</Text>}
        </View>
      </View>
      {hung === undefined || hung === null ? (
        <View style={styles.buttons}>
          <Choice label="Op proef" hint="eerst bij je kleren kijken" onPress={() => onHang(false)} />
          <Choice label="Heb ik al" hint="hang in mijn kast" primary onPress={() => onHang(true)} />
        </View>
      ) : (
        <Animated.View entering={ZoomIn.springify().damping(12)} style={[styles.button, styles.primary, styles.done]}>
          <Icon name="check" size={20} color={colors.onInk} weight="bold" />
          <Text style={[type.h3, { color: colors.onInk }]}>{hung ? "Hangt zo in je kast" : "Hangt zo op proef"}</Text>
        </Animated.View>
      )}
    </Animated.View>
  );
}

function Choice({ label, hint, primary, onPress }: { label: string; hint: string; primary?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${hint}`}
      onPress={() => {
        click();
        onPress();
      }}
      style={({ pressed }) => [styles.button, { flex: 1 }, primary && styles.primary, pressed && { transform: [{ scale: 0.97 }] }]}
    >
      <Text style={[type.h3, primary && { color: colors.onInk }]}>{label}</Text>
      <Text style={[type.small, { fontSize: 12, lineHeight: 15 }, primary && { color: colors.onPrimaryMuted }]} numberOfLines={1}>
        {hint}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: space.md, alignItems: "center" },
  image: { width: 72, height: 90, borderRadius: radius.sm, backgroundColor: colors.surfaceAlt },
  price: { fontFamily: fonts.monoMedium, fontSize: 15, lineHeight: 20, color: colors.ink, marginTop: 2 },
  buttons: { flexDirection: "row", gap: space.md },
  button: { minHeight: 60, borderRadius: radius.button, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center", paddingHorizontal: space.sm, gap: 1 },
  primary: { backgroundColor: colors.primary, borderColor: colors.primary },
  done: { flexDirection: "row", gap: space.sm },
});
