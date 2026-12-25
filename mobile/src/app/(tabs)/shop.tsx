import * as Clipboard from "expo-clipboard";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import Animated, { FadeInDown, LinearTransition } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";
import { Icon } from "@/components/Icon";
import { JobTile } from "@/components/JobTile";
import { ProductBar } from "@/components/ProductBar";
import { ScreenHeader } from "@/components/ScreenHeader";
import { Sheet } from "@/components/Sheet";
import { ShopCard } from "@/components/ShopCard";
import { errorMessage, formatPrice } from "@/lib/api";
import { useUserId } from "@/lib/auth";
import { useItems, useShopItems } from "@/lib/data";
import { click, done } from "@/lib/feel";
import { findProducts, readLink } from "@/lib/find";
import { hangProduct, type Job, useIntake } from "@/lib/intake";
import { CATEGORY_ICONS } from "@/lib/icons";
import { useTabBarSpace } from "@/lib/layout";
import { openOutside } from "@/lib/outside";
import { linkIn, type Product } from "@/lib/product";
import { SHOPS, useIdeas } from "@/lib/shop";
import { colors, fonts, PAGE, radius, space, type } from "@/lib/theme";

type Found = { kind: "none" } | { kind: "busy"; text: string } | { kind: "list"; query: string; products: Product[] } | { kind: "note"; text: string; url?: string };

/** Kleding van buiten je kast: zoek, plak een link of blader in een winkel, en probeer het bij wat je al hebt. */
export default function Shop() {
  const userId = useUserId();
  const { width } = useWindowDimensions();
  const tabSpace = useTabBarSpace();
  const { data: wishes, loading } = useShopItems();
  const { data: owned } = useItems();
  const jobs = useIntake().filter((j) => j.product), mine = jobs.filter((j) => j.owned), tries = jobs.filter((j) => !j.owned);
  const { ideas, loading: thinking, error, refresh } = useIdeas(owned.length >= 3);
  const [text, setText] = useState("");
  const [found, setFound] = useState<Found>({ kind: "none" });
  const [product, setProduct] = useState<Product | null>(null);
  const [hung, setHung] = useState<boolean | null>(null);
  const half = (width - PAGE * 2 - space.md) / 2, third = (width - PAGE * 2 - space.lg * 2) / 3;

  /** Opent een winkel in de app; in een browser kan dat niet en gaat hij ernaast open. */
  const visit = (url: string) => (Platform.OS === "web" ? openOutside(url) : router.push({ pathname: "/shop/browse", params: { url } }));

  async function go(input: string) {
    const value = input.trim();
    if (!value) return setFound({ kind: "none" });
    setText(value);
    const link = linkIn(value);
    try {
      if (link) {
        setFound({ kind: "busy", text: "Even kijken wat dit is…" });
        const it = await readLink(link);
        if (it) {
          setFound({ kind: "none" });
          setText("");
          show(it);
        } else if (Platform.OS === "web") {
          setFound({ kind: "note", text: "Deze winkel laat zich niet uitlezen. Bewaar de productfoto en voeg hem toe uit je galerij.", url: link });
        } else {
          // De winkel wil alleen een echte browser: dan bladeren we er gewoon heen.
          setFound({ kind: "none" });
          visit(link);
        }
        return;
      }
      setFound({ kind: "busy", text: `Zoeken naar ${value}…` });
      const res = await findProducts(value);
      if (res.products.length) setFound({ kind: "list", query: value, products: res.products });
      else if (res.ready) setFound({ kind: "note", text: `Niets gevonden voor "${value}".`, url: res.searchUrl });
      else {
        // Zonder zoeksleutel zoek je bij Google Shopping; van daaruit hang je het net zo op.
        const opened = visit(res.searchUrl);
        const where = opened ? "De resultaten staan ernaast." : "Zoek verder bij Google Shopping.";
        setFound(Platform.OS === "web" ? { kind: "note", text: `${where} Kopieer daar een productlink en plak hem hier.`, url: res.searchUrl } : { kind: "none" });
      }
    } catch (err) {
      setFound({ kind: "note", text: errorMessage(err) });
    }
  }

  async function paste() {
    click();
    const copied = await Clipboard.getStringAsync().catch(() => "");
    const link = linkIn(copied);
    if (link) go(link);
    else setFound({ kind: "note", text: "Er staat geen link op je klembord. Kopieer er een in de winkel en tik nog eens." });
  }

  function show(p: Product) {
    setHung(null);
    setProduct(p);
  }
  function hang(isOwned: boolean) {
    if (!product) return;
    hangProduct(userId, product, isOwned);
    setHung(isOwned);
    done();
    setTimeout(() => setProduct(null), 900);
  }

  const searching = found.kind === "list" || found.kind === "busy";
  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: PAGE, paddingBottom: tabSpace, gap: space.lg }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <ScreenHeader title="Winkel" sub="Probeer het bij je eigen kleren voor je koopt" />
        <View style={styles.field}>
          <Icon name="search" size={20} color={colors.muted} weight="regular" />
          <TextInput
            style={styles.input}
            value={text}
            onChangeText={setText}
            onSubmitEditing={() => go(text)}
            placeholder="Zoek of plak een link"
            placeholderTextColor={colors.muted}
            returnKeyType="search"
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="Zoek kleding of plak een link van een winkel"
          />
          {text ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Zoeken wissen" onPress={() => { setText(""); setFound({ kind: "none" }); }} style={styles.inField}>
              <Icon name="close" size={18} color={colors.ink} weight="regular" />
            </Pressable>
          ) : (
            <Pressable accessibilityRole="button" accessibilityLabel="Link plakken" onPress={paste} style={[styles.inField, styles.paste]}>
              <Text style={[type.h3, { color: colors.onInk }]}>Plak</Text>
            </Pressable>
          )}
        </View>

        {found.kind === "busy" && (
          <View style={styles.busy}>
            <ActivityIndicator color={colors.ink} />
            <Text style={type.body}>{found.text}</Text>
          </View>
        )}
        {found.kind === "note" && (
          <View style={styles.note}>
            <Text style={type.body}>{found.text}</Text>
            {found.url && (
              <Pressable accessibilityRole="link" onPress={() => visit(found.url!)} style={styles.noteLink}>
                <Text style={type.link}>Open de winkel</Text>
              </Pressable>
            )}
          </View>
        )}
        {found.kind === "list" && (
          <View style={styles.grid}>
            {found.products.map((p, i) => (
              <Animated.View key={p.url + i} entering={FadeInDown.delay(Math.min(i, 8) * 45).springify().damping(17).stiffness(170).mass(1)}>
                <Pressable accessibilityRole="button" accessibilityLabel={p.title} onPress={() => (p.images.length ? show(p) : visit(p.url))} style={({ pressed }) => [{ width: half }, pressed && { transform: [{ scale: 0.98 }] }]}>
                  <Image source={{ uri: p.images[0] }} style={[styles.image, { height: half * 1.2 }]} contentFit="contain" transition={150} />
                  <Text style={[type.bodyMedium, { marginTop: space.sm }]} numberOfLines={2}>
                    {p.title}
                  </Text>
                  <Text style={type.small} numberOfLines={1}>
                    {[formatPrice({ price: p.price ?? null, currency: p.currency ?? null }), p.source].filter(Boolean).join(" bij ")}
                  </Text>
                </Pressable>
              </Animated.View>
            ))}
          </View>
        )}

        {!searching && (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.shops}>
              {SHOPS.map((s) => (
                <Pressable key={s.name} accessibilityRole="link" onPress={() => visit(s.url)} style={({ pressed }) => [styles.shop, pressed && { transform: [{ scale: 0.96 }] }]}>
                  <Text style={type.h3}>{s.name}</Text>
                </Pressable>
              ))}
            </ScrollView>

            {mine.length > 0 && <Text style={styles.heading}>Voor in je kast</Text>}
            {mine.length > 0 && <Hanging jobs={mine} width={third} />}
            {(tries.length > 0 || wishes.length > 0) && <Text style={styles.heading}>Op proef</Text>}
            {tries.length > 0 && <Hanging jobs={tries} width={third} />}
            {wishes.length > 0 && (
              <View style={styles.grid}>
                {wishes.filter((w) => !tries.some((j) => j.item?.id === w.id)).map((w) => (
                  <ShopCard key={w.id} item={w} width={half} />
                ))}
              </View>
            )}

            {!loading && jobs.length === 0 && wishes.length === 0 && (
              <Text style={[type.body, { color: colors.muted }]}>
                {Platform.OS === "web" ? "Open een winkel, kopieer de link van iets moois en tik hier op Plak." : "Open een winkel en tik bij iets moois op Op proef."} Het komt hier te hangen, en je probeert het aan het rek bij je eigen kleren.
              </Text>
            )}
            {(ideas || thinking || error) && <Text style={styles.heading}>Dit mist nog in je kast</Text>}
            {thinking && !ideas && (
              <View style={styles.busy}>
                <ActivityIndicator color={colors.ink} />
                <Text style={type.body}>Je kast doorkijken…</Text>
              </View>
            )}
            {error && !ideas && (
              <Pressable accessibilityRole="button" onPress={refresh}>
                <Text style={type.body}>{error} Tik om het nog eens te proberen.</Text>
              </Pressable>
            )}
            {ideas?.map((idea, i) => (
              <Animated.View key={idea.name} entering={FadeInDown.delay(i * 60).springify().damping(18).stiffness(170).mass(1)}>
                <Pressable accessibilityRole="button" accessibilityLabel={`Zoek ${idea.name}`} onPress={() => go(idea.query)} style={({ pressed }) => [styles.idea, pressed && { transform: [{ scale: 0.985 }] }]}>
                  <View style={styles.ideaIcon}>
                    <Icon name={CATEGORY_ICONS[idea.category] ?? "shop"} size={24} color={colors.ink} weight="regular" />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={type.h3}>{idea.name}</Text>
                    <Text style={type.small} numberOfLines={3}>
                      {idea.reasoning}
                    </Text>
                  </View>
                  <Icon name="forward" size={18} color={colors.muted} weight="bold" />
                </Pressable>
              </Animated.View>
            ))}
            {loading && <ActivityIndicator color={colors.ink} />}
          </>
        )}
      </ScrollView>

      <Sheet open={Boolean(product)} onClose={() => setProduct(null)}>
        {product && (
          <>
            <ProductBar product={product} onHang={hang} hung={hung} />
            <Pressable accessibilityRole="link" onPress={() => { setProduct(null); visit(product.url); }} style={styles.more}>
              <Text style={type.link}>Bekijk in de winkel</Text>
            </Pressable>
          </>
        )}
      </Sheet>
    </SafeAreaView>
  );
}

const Hanging = ({ jobs, width }: { jobs: Job[]; width: number }) => (
  <Animated.View layout={LinearTransition} style={[styles.grid, { columnGap: space.lg }]}>
    {jobs.map((job) => (
      <JobTile key={job.id} job={job} width={width} />
    ))}
  </Animated.View>
);

const styles = StyleSheet.create({
  heading: { ...type.h2, marginTop: space.md, marginBottom: -space.xs },
  root: { flex: 1, backgroundColor: colors.bg },
  field: { height: 54, flexDirection: "row", alignItems: "center", gap: space.sm, paddingLeft: space.lg, paddingRight: 5, borderRadius: radius.card, backgroundColor: colors.surface },
  input: { flex: 1, minWidth: 0, height: "100%", fontFamily: fonts.bodyMedium, fontSize: 16, color: colors.ink },
  inField: { minWidth: 44, height: 44, borderRadius: radius.card - 4, alignItems: "center", justifyContent: "center" },
  paste: { paddingHorizontal: space.lg, backgroundColor: colors.ink },
  busy: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 56 },
  note: { padding: space.lg, borderRadius: radius.card, backgroundColor: colors.surface, gap: space.xs },
  noteLink: { minHeight: 44, justifyContent: "center" },
  bleed: { marginHorizontal: -PAGE, flexGrow: 0 },
  shops: { paddingHorizontal: PAGE, gap: space.sm },
  shop: { minHeight: 44, justifyContent: "center", paddingHorizontal: space.lg, borderRadius: radius.round, backgroundColor: colors.surface },
  grid: { flexDirection: "row", flexWrap: "wrap", columnGap: space.md, rowGap: space.xl },
  image: { width: "100%", borderRadius: radius.card, backgroundColor: colors.surface },
  idea: { flexDirection: "row", alignItems: "center", gap: space.md, paddingBottom: space.lg, borderBottomWidth: 1, borderColor: colors.line },
  ideaIcon: { width: 52, height: 52, borderRadius: radius.card, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
  more: { minHeight: 44, alignItems: "center", justifyContent: "center" },
});
