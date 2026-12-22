import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Button } from "@/components/Button";
import { Chip } from "@/components/Chip";
import { ChipRow } from "@/components/ChipRow";
import { ItemImage } from "@/components/ItemImage";
import { OutfitCard } from "@/components/OutfitCard";
import { Screen } from "@/components/Screen";
import { SectionHeader } from "@/components/SectionHeader";
import { VerdictRow } from "@/components/VerdictRow";
import { WeatherField } from "@/components/WeatherField";
import { OUTFIT_SELECT, errorMessage, generateOutfits, shopSuggestions, type ShopSource } from "@/lib/api";
import { ShopCard, ShopCardSkeleton } from "@/components/ShopCard";
import { localDay } from "@/lib/daily";
import { useItem, useTaste } from "@/lib/data";
import { supabase } from "@/lib/supabase";
import { SEASONS, SEASON_LABELS, currentSeason, type Season } from "@/lib/taxonomy";
import { colors, fonts, radius, space, type } from "@/lib/theme";
import { useWeather } from "@/lib/weather";
import { outfitItems, type ClothingItem, type Outfit } from "@/lib/types";
import { Icon } from "@/components/Icon";
import { OCCASION_ICONS, SEASON_ICONS } from "@/lib/icons";

const OCCASIONS = ["Werk", "Casual", "Date", "Feest", "Sport", "Bruiloft"];

/** "12 graden en regen" -> 12; zonder getal niets. */
function degreesIn(text: string): number | undefined {
  const m = text.match(/(-?\d{1,2})\s*(?:°|graden|c\b)/i);
  return m ? Number(m[1]) : undefined;
}

export default function Generate() {
  const { anchor } = useLocalSearchParams<{ anchor?: string }>();
  const { data: anchorItem } = useItem(anchor ?? "");
  const [occasion, setOccasion] = useState<string | null>(null);
  const [custom, setCustom] = useState("");
  const [season, setSeason] = useState<Season>(currentSeason());
  const [weather, setWeather] = useState("");
  const forecast = useWeather();
  const { data: taste, reload: reloadTaste } = useTaste();
  const [count, setCount] = useState(3);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<Outfit[]>([]);
  const [shop, setShop] = useState<{
    loading: boolean;
    items: ClothingItem[];
    shopping: ShopSource | null;
    error: string | null;
  }>({ loading: false, items: [], shopping: null, error: null });

  /** Zoekt online naar stukken die je kast aanvullen, met dezelfde gelegenheid en hetzelfde seizoen. */
  async function findShopItems() {
    setShop((s) => ({ ...s, loading: true, error: null }));
    try {
      const res = await shopSuggestions({
        occasion: custom.trim() || occasion || undefined,
        season: SEASON_LABELS[season],
        count: 4,
      });
      setShop({ loading: false, items: res.items, shopping: res.shopping, error: null });
    } catch (err) {
      setShop((s) => ({ ...s, loading: false, error: errorMessage(err) }));
    }
  }

  async function run() {
    setLoading(true);
    setError(null);
    try {
      const res = await generateOutfits({
        occasion: custom.trim() || occasion || undefined,
        season: SEASON_LABELS[season],
        weather: weather.trim() || forecast.weather?.text,
        temperature: weather.trim() ? degreesIn(weather) : forecast.weather?.feels,
        today: localDay(),
        count,
        anchor_item_id: anchor || undefined,
      });
      // Opnieuw ophalen met de gekoppelde kledingstukken voor de collage.
      const ids = res.outfits.map((o) => o.id);
      const { data } = await supabase.from("outfits").select(OUTFIT_SELECT).in("id", ids);
      setResults(((data ?? []) as unknown as Outfit[]).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)));
      // Daarna (niet blokkerend) online aanvullingen zoeken.
      if (!anchor) findShopItems();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <Screen edges={["bottom"]}>
      {anchor && anchorItem && (
        <View style={styles.anchor}>
          <ItemImage path={anchorItem.image_path} color={anchorItem.primary_color} style={styles.anchorImg} />
          <View style={{ flex: 1 }}>
            <Text style={type.label}>Outfits rond</Text>
            <Text style={type.bodyMedium}>{anchorItem.name}</Text>
          </View>
        </View>
      )}

      <SectionHeader title="Gelegenheid" />
      <ChipRow wrap>
        {OCCASIONS.map((o) => (
          <Chip
            key={o}
            icon={OCCASION_ICONS[o]}
            label={o}
            selected={occasion === o && !custom}
            onPress={() => {
              setOccasion(occasion === o ? null : o);
              setCustom("");
            }}
          />
        ))}
      </ChipRow>
      <TextInput
        style={[styles.input, { marginTop: space.md }]}
        value={custom}
        onChangeText={setCustom}
        placeholder="Of beschrijf het zelf, bijv. etentje bij schoonouders"
        placeholderTextColor={colors.muted}
        accessibilityLabel="Eigen gelegenheid"
      />

      <SectionHeader title="Seizoen" />
      <ChipRow wrap>
        {SEASONS.map((s) => (
          <Chip key={s} icon={SEASON_ICONS[s]} label={SEASON_LABELS[s]} selected={season === s} onPress={() => setSeason(s)} />
        ))}
      </ChipRow>

      <SectionHeader title="Weer" />
      <WeatherField forecast={forecast} value={weather} onChange={setWeather} />

      <SectionHeader title="Aantal outfits" />
      <View style={styles.stepper}>
        <StepButton icon="remove" label="Minder" onPress={() => setCount(Math.max(1, count - 1))} disabled={count <= 1} />
        <Text style={styles.count} accessibilityLiveRegion="polite">
          {count}
        </Text>
        <StepButton icon="add" label="Meer" onPress={() => setCount(Math.min(5, count + 1))} disabled={count >= 5} />
      </View>

      <Button
        label={loading ? "Stylist aan het werk…" : "Genereer outfits"}
        icon="generate"
        onPress={run}
        loading={loading}
        size="lg"
        style={{ marginTop: space.xxl }}
      />
      {error && <Text style={[type.small, styles.error]}>{error}</Text>}

      {results.length > 0 && (
        <>
          <SectionHeader title="Voorstellen" />
          <View style={{ gap: space.md }}>
            {results.map((o) => (
              <View key={o.id} style={{ gap: space.sm }}>
                <OutfitCard outfit={o} />
                <VerdictRow items={outfitItems(o)} taste={taste} onChange={reloadTaste} />
                {o.reasoning && (
                  <View style={styles.reason}>
                    <Icon name="ai" size={13} color={colors.smart} weight="fill" />
                    <Text style={[type.small, { flex: 1, color: colors.ink }]}>{o.reasoning}</Text>
                  </View>
                )}
              </View>
            ))}
          </View>
        </>
      )}

      {!anchor && (
        <>
          <SectionHeader title="Aanvullen uit de winkel" />
          <Text style={[type.small, { marginBottom: space.md }]}>
            Stukken die je nog niet hebt, maar die veel combinaties met je kast mogelijk maken. Tik erop voor outfits en
            om ze te passen.
          </Text>
          {shop.loading ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.carousel} style={styles.carouselBleed}>
              {[0, 1, 2].map((i) => (
                <ShopCardSkeleton key={i} />
              ))}
            </ScrollView>
          ) : shop.items.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.carousel} style={styles.carouselBleed}>
              {shop.items.map((item) => (
                <ShopCard key={item.id} item={item} />
              ))}
            </ScrollView>
          ) : null}
          {shop.shopping === "links" && !shop.loading && (
            <Text style={[type.small, { marginTop: space.md }]}>
              Zet een gratis SerpApi-sleutel aan voor productfoto&apos;s en passen.
            </Text>
          )}
          {shop.error && <Text style={[type.small, styles.error]}>{shop.error}</Text>}
          <Button
            label={shop.items.length ? "Andere aanvullingen zoeken" : "Zoek aanvullingen online"}
            icon="shop"
            variant="secondary"
            onPress={findShopItems}
            loading={shop.loading}
            style={{ marginTop: space.lg }}
          />
        </>
      )}
    </Screen>
  );
}

function StepButton({
  icon,
  label,
  onPress,
  disabled,
}: {
  icon: "add" | "remove";
  label: string;
  onPress: () => void;
  disabled: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      style={[styles.stepBtn, disabled && { opacity: 0.4 }]}
    >
      <Icon name={icon} size={18} color={colors.ink} weight="regular" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  anchor: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    padding: space.md,
    marginTop: space.md,
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  anchorImg: { width: 48, height: 64, borderRadius: radius.sm },
  input: {
    minHeight: 50,
    borderRadius: radius.input,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    paddingHorizontal: space.lg,
    fontFamily: fonts.body,
    fontSize: 15,
    color: colors.ink,
  },
  stepper: { flexDirection: "row", alignItems: "center", gap: space.lg },
  stepBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  count: { fontFamily: fonts.display, fontSize: 36, lineHeight: 40, color: colors.ink, minWidth: 32, textAlign: "center" },
  error: { color: colors.danger, marginTop: space.md },
  carousel: { gap: space.md, paddingHorizontal: space.xl },
  carouselBleed: { marginHorizontal: -space.xl },
  reason: {
    flexDirection: "row",
    gap: space.sm,
    padding: space.lg,
    borderRadius: radius.card,
    backgroundColor: colors.smartSoft,
  },
});
