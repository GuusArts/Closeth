import { StyleSheet, Text, View } from "react-native";
import { colors, fonts, radius, space, type } from "@/lib/theme";
import type { ClothingItem } from "@/lib/types";
import { useFit } from "@/lib/useFit";

/** Waarom een outfit de score heeft die hij heeft: drie balkjes, wat goed gaat en wat beter kan. */
export function FitCard({ items, outfitId }: { items: ClothingItem[]; /** Bewaart de score bij deze outfit. */ outfitId?: string }) {
  const { feedback: f, error, loading } = useFit(items.map((i) => i.id), outfitId);
  if (items.length < 2) return null;
  if (!f) return <Text style={type.small}>{loading ? "Even passen of dit bij elkaar hoort…" : error}</Text>;
  // Zonder patroon valt er over patronen niets te zeggen.
  const printed = items.some((i) => i.pattern && i.pattern !== "solid");
  const bars: [string, number][] = [["Kleur", f.color], ...(printed ? [["Patroon", f.pattern] as [string, number]] : []), ["Stijl", f.style]];
  const lines = [...f.good, ...f.improve];
  return (
    <View style={{ gap: space.lg }}>
      <View style={styles.bars}>
        {bars.map(([name, value]) => (
          <View key={name} style={styles.bar} accessible accessibilityLabel={`${name} ${value} van de 100`}>
            <View style={styles.head}>
              <Text style={type.small}>{name}</Text>
              <Text style={styles.value}>{value}</Text>
            </View>
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${value}%` }]} />
            </View>
          </View>
        ))}
      </View>
      <View style={{ gap: space.sm }}>
        {(lines.length ? lines : ["Niets springt eruit, positief of negatief: een neutrale combinatie."]).map((t) => (
          <Text key={t} style={type.body}>
            {t}
          </Text>
        ))}
        <Text style={type.small}>Beter dan {f.score}% van willekeurige combinaties.</Text>
      </View>
      {f.swap && (
        <View style={styles.tip}>
          <Text style={[type.bodyMedium, { flex: 1 }]}>Beter met je {f.swap.add_name.charAt(0).toLowerCase() + f.swap.add_name.slice(1)}</Text>
          <View style={styles.score}>
            <Text style={[styles.value, { color: colors.onInk }]}>{f.swap.score}</Text>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bars: { flexDirection: "row", gap: space.lg },
  bar: { flex: 1, gap: 6 },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  value: { fontFamily: fonts.bodySemi, fontSize: 14, lineHeight: 19, color: colors.ink },
  track: { height: 4, borderRadius: 2, backgroundColor: colors.surfaceAlt, overflow: "hidden" },
  fill: { height: 4, borderRadius: 2, backgroundColor: colors.ink },
  tip: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 56, paddingHorizontal: space.lg, borderRadius: radius.card, backgroundColor: colors.surface },
  score: { minWidth: 34, height: 34, borderRadius: 17, backgroundColor: colors.thread, alignItems: "center", justifyContent: "center" },
});
