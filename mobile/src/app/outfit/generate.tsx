import { Feather } from "@expo/vector-icons";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Button } from "@/components/Button";
import { Chip } from "@/components/Chip";
import { ChipRow } from "@/components/ChipRow";
import { ItemImage } from "@/components/ItemImage";
import { OutfitCard } from "@/components/OutfitCard";
import { Screen } from "@/components/Screen";
import { SectionHeader } from "@/components/SectionHeader";
import { OUTFIT_SELECT, errorMessage, generateOutfits } from "@/lib/api";
import { useItem } from "@/lib/data";
import { supabase } from "@/lib/supabase";
import { SEASONS, SEASON_LABELS, currentSeason, type Season } from "@/lib/taxonomy";
import { colors, fonts, radius, space, type } from "@/lib/theme";
import type { Outfit } from "@/lib/types";

const OCCASIONS = ["Werk", "Casual", "Date", "Feest", "Sport", "Bruiloft"];

export default function Generate() {
  const { anchor } = useLocalSearchParams<{ anchor?: string }>();
  const { data: anchorItem } = useItem(anchor ?? "");
  const [occasion, setOccasion] = useState<string | null>(null);
  const [custom, setCustom] = useState("");
  const [season, setSeason] = useState<Season>(currentSeason());
  const [weather, setWeather] = useState("");
  const [count, setCount] = useState(3);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<Outfit[]>([]);

  async function run() {
    setLoading(true);
    setError(null);
    try {
      const res = await generateOutfits({
        occasion: custom.trim() || occasion || undefined,
        season: SEASON_LABELS[season],
        weather: weather.trim() || undefined,
        count,
        anchor_item_id: anchor || undefined,
      });
      // Opnieuw ophalen met de gekoppelde kledingstukken voor de collage.
      const ids = res.outfits.map((o) => o.id);
      const { data } = await supabase.from("outfits").select(OUTFIT_SELECT).in("id", ids);
      setResults(((data ?? []) as unknown as Outfit[]).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)));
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
          <ItemImage path={anchorItem.image_path} style={styles.anchorImg} />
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
          <Chip key={s} label={SEASON_LABELS[s]} selected={season === s} onPress={() => setSeason(s)} />
        ))}
      </ChipRow>

      <SectionHeader title="Weer (optioneel)" />
      <TextInput
        style={styles.input}
        value={weather}
        onChangeText={setWeather}
        placeholder="Bijv. 12 graden en regen"
        placeholderTextColor={colors.muted}
        accessibilityLabel="Weer"
      />

      <SectionHeader title="Aantal outfits" />
      <View style={styles.stepper}>
        <StepButton icon="minus" label="Minder" onPress={() => setCount(Math.max(1, count - 1))} disabled={count <= 1} />
        <Text style={styles.count} accessibilityLiveRegion="polite">
          {count}
        </Text>
        <StepButton icon="plus" label="Meer" onPress={() => setCount(Math.min(5, count + 1))} disabled={count >= 5} />
      </View>

      <Button
        label={loading ? "Stylist aan het werk…" : "Genereer outfits"}
        icon="star"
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
                {o.reasoning && (
                  <View style={styles.reason}>
                    <Feather name="star" size={13} color={colors.gold} />
                    <Text style={[type.small, { flex: 1, color: colors.ink }]}>{o.reasoning}</Text>
                  </View>
                )}
              </View>
            ))}
          </View>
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
  icon: "plus" | "minus";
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
      <Feather name={icon} size={18} color={colors.ink} />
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
  reason: {
    flexDirection: "row",
    gap: space.sm,
    padding: space.lg,
    borderRadius: radius.card,
    backgroundColor: colors.goldSoft,
  },
});
