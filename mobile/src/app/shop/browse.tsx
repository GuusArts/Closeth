import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "@/components/Icon";
import { ProductBar } from "@/components/ProductBar";
import { type ShopPage, ShopWindow } from "@/components/ShopWindow";
import { useUserId } from "@/lib/auth";
import { done } from "@/lib/feel";
import { hangProduct } from "@/lib/intake";
import { type Product, readProduct } from "@/lib/product";
import { colors, PAGE, radius, space, type } from "@/lib/theme";

const hostOf = (url: string) => url.replace(/^https?:\/\/(www\d?\.)?/i, "").split(/[/?#]/)[0];

/** Bladeren in een echte webwinkel, met onderaan altijd de knop om wat je ziet op te hangen. */
export default function Browse() {
  const userId = useUserId();
  const insets = useSafeAreaInsets();
  const { url } = useLocalSearchParams<{ url: string }>();
  const start = /^https:\/\//i.test(url ?? "") ? url : "https://www.zalando.nl/";
  const [at, setAt] = useState(start);
  const [loading, setLoading] = useState(Platform.OS !== "web");
  const [product, setProduct] = useState<Product | null>(null);
  const [back, setBack] = useState<{ go: () => void } | null>(null);
  /** Per adres of het net opgehangen is, en waar. */
  const [hung, setHung] = useState<{ url: string; owned: boolean } | null>(null);
  const last = useRef("");

  const onPage = useCallback((page: ShopPage) => {
    setAt(page.url);
    const found = readProduct(page.html, page.url, page.big) ?? null;
    const mark = `${page.url} ${found?.title} ${found?.images[0]}`;
    if (last.current === mark) return;
    last.current = mark;
    setProduct(found);
  }, []);
  const onBackable = useCallback((go: (() => void) | null) => setBack(go && { go }), []);

  function hang(owned: boolean) {
    if (!product) return;
    hangProduct(userId, product, owned);
    setHung({ url: product.url, owned });
    done();
  }

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.bar}>
        <Pressable accessibilityRole="button" accessibilityLabel="Winkel sluiten" onPress={() => router.back()} style={styles.square}>
          <Icon name="close" size={22} color={colors.ink} weight="regular" />
        </Pressable>
        <Text style={[type.h3, { flex: 1, textAlign: "center" }]} numberOfLines={1}>
          {hostOf(at)}
        </Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Vorige pagina" disabled={!back} onPress={() => back?.go()} style={[styles.square, !back && { opacity: 0.3 }]}>
          <Icon name="back" size={22} color={colors.ink} weight="regular" />
        </Pressable>
      </View>
      <View style={{ flex: 1 }}>
        <ShopWindow url={start} onPage={onPage} onLoading={setLoading} onBackable={onBackable} />
        {loading && (
          <View pointerEvents="none" style={styles.loading}>
            <ActivityIndicator color={colors.ink} />
          </View>
        )}
      </View>
      {Platform.OS !== "web" && (
        <View style={[styles.sheet, { paddingBottom: insets.bottom + space.lg }]}>
          {product ? (
            <ProductBar key={product.url} product={product} onHang={hang} hung={hung?.url === product.url ? hung.owned : null} />
          ) : (
            <Animated.View entering={FadeIn} style={styles.hint}>
              <Icon name="wardrobe" size={22} color={colors.ink} weight="regular" />
              <Text style={[type.body, { flex: 1 }]}>Open een kledingstuk. Dan kun je het hier ophangen.</Text>
            </Animated.View>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  bar: { height: 60, flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.md },
  square: { width: 48, height: 48, borderRadius: radius.card, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
  loading: { position: "absolute", top: space.lg, alignSelf: "center", padding: space.sm, borderRadius: radius.round, backgroundColor: colors.bg },
  sheet: { backgroundColor: colors.bg, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, marginTop: -space.lg, paddingHorizontal: PAGE, paddingTop: space.lg },
  hint: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: space.md },
});
