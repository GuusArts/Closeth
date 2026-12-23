import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import type { FitSwap } from "@/lib/api";
import { colors, fonts, PAGE, space, type } from "@/lib/theme";
import type { ClothingItem } from "@/lib/types";
import { useFit } from "@/lib/useFit";
import { Cutout } from "./Cutout";
import { Icon } from "./Icon";
import { stitch } from "./Thread";

interface Props {
  items: ClothingItem[];
  /** Bewaart de score bij deze outfit. */
  outfitId?: string;
  /** Alleen bij samenstellen: past de ruiltip toe. */
  onSwap?: (swap: FitSwap) => void;
  /** false: alleen de uitleg, als de stukken al aan het rek te zien zijn. */
  board?: boolean;
}

const H = 292;
/** Plekken op het groene vlak, als deel van breedte en hoogte (midden van het stuk). */
const SPOTS: Record<number, [number, number][]> = {
  2: [[0.27, 0.5], [0.73, 0.5]],
  3: [[0.24, 0.32], [0.74, 0.4], [0.36, 0.8]],
  4: [[0.22, 0.3], [0.72, 0.28], [0.26, 0.77], [0.74, 0.77]],
  5: [[0.2, 0.28], [0.52, 0.24], [0.83, 0.36], [0.28, 0.78], [0.7, 0.8]],
};
/** Vanaf zes stukken: rijen van drie of vier, licht verspringend. */
function layout(n: number): [number, number][] {
  if (SPOTS[n]) return SPOTS[n];
  const cols = n <= 6 ? 3 : n <= 8 ? 4 : 5, rows = Math.ceil(n / cols);
  return Array.from({ length: n }, (_, i) => {
    const c = i % cols, r = Math.floor(i / cols);
    return [(c + 0.5) / cols, (r + 0.5) / rows + (c % 2 ? 0.05 : -0.03)];
  });
}

/** De draad: laat per paar zien of het strak of los zit, met uitleg en een ruiltip. */
export function FitCard({ items, outfitId, onSwap, board = true }: Props) {
  const { width: screen } = useWindowDimensions();
  const width = screen - PAGE * 2;
  const { feedback: f, error, loading } = useFit(items.map((i) => i.id), outfitId);
  if (items.length < 2) return null;

  const shown = items.slice(0, 9);
  const spots = layout(shown.length);
  const size = shown.length <= 3 ? 128 : shown.length === 4 ? 116 : shown.length <= 6 ? 96 : 78;
  const at = (id: string) => {
    const i = shown.findIndex((x) => x.id === id);
    return i < 0 ? undefined : { x: spots[i][0] * width, y: spots[i][1] * H };
  };
  const lines = (f?.pairs ?? [])
    .map((p) => ({ ...p, a: at(p.a_id), b: at(p.b_id) }))
    .filter((p): p is typeof p & { a: { x: number; y: number }; b: { x: number; y: number } } => Boolean(p.a && p.b));
  // Veel stukken geven veel paren; laat dan alleen de sterkste en de losse draden zien.
  const visible = lines.length <= 6 ? lines : [...lines].sort((a, b) => b.score - a.score).filter((p, i) => i < 5 || p.score < 35);
  const loosest = lines.length ? lines.reduce((m, p) => (p.score < m.score ? p : m)) : undefined;

  return (
    <View style={styles.wrap}>
      {board && (
        <View style={[styles.board, { width, height: H }]}>
          {f && (
            <Text style={styles.ghost} accessible={false}>
              {f.score}
            </Text>
          )}
          <Svg width={width} height={H} style={StyleSheet.absoluteFill} pointerEvents="none" accessible={false}>
            {visible.map((p) => (
              <Path
                key={p.a_id + p.b_id}
                d={stitch(p.a, p.b, p.score + 25)}
                fill="none"
                stroke={p.score < 35 ? colors.loose : colors.bg}
                strokeOpacity={p.score < 35 ? 1 : 0.35 + p.score / 160}
                strokeWidth={3.5}
                strokeDasharray="9 7"
                strokeLinecap="round"
              />
            ))}
          </Svg>
          {shown.map((item, i) => (
            <Cutout
              key={item.id}
              item={item}
              width={size}
              height={item.category === "shoes" || item.category === "accessory" ? size * 0.72 : size}
              style={{
                position: "absolute",
                left: spots[i][0] * width - size / 2,
                top: spots[i][1] * H - (item.category === "shoes" || item.category === "accessory" ? size * 0.36 : size / 2),
              }}
            />
          ))}
          {loosest && loosest.score < 35 && (
            <View style={[styles.knot, { left: (loosest.a.x + loosest.b.x) / 2 - 34, top: (loosest.a.y + loosest.b.y) / 2 - 14 }]}>
              <Text style={styles.knotText}>zit los</Text>
            </View>
          )}
        </View>
      )}

      {f ? (
        <View style={{ gap: space.md }}>
          <Text style={type.display}>
            {f.verdict}: {f.score}
          </Text>
          <Text style={[type.eyebrow, { color: colors.ink }]}>
            kleur {f.color} / patroon {f.pattern} / stijl {f.style}
          </Text>
          {[...f.good, ...f.improve].map((t) => (
            <Text key={t} style={[type.body, { color: colors.inkSoft }]}>
              {t}
            </Text>
          ))}
          {f.good.length + f.improve.length === 0 && (
            <Text style={[type.body, { color: colors.inkSoft }]}>Niets springt eruit, positief of negatief: een neutrale combinatie.</Text>
          )}
          <Text style={type.small}>Het cijfer betekent: beter dan {f.score}% van willekeurige combinaties.</Text>
          {f.swap && (
            <Pressable
              accessibilityRole={onSwap ? "button" : undefined}
              disabled={!onSwap}
              onPress={() => onSwap?.(f.swap!)}
              style={({ pressed }) => [styles.tip, pressed && { opacity: 0.8 }]}
            >
              <Icon name="needle" size={26} color={colors.accentText} weight="regular" />
              <Text style={[type.h3, { flex: 1 }]}>
                {onSwap ? "Ruil voor" : "Tip: beter met"} je {f.swap.add_name.charAt(0).toLowerCase() + f.swap.add_name.slice(1)}, dan wordt het {f.swap.score}
              </Text>
            </Pressable>
          )}
        </View>
      ) : (
        <Text style={type.small}>{loading ? "Even passen of dit bij elkaar hoort…" : error}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: space.xl, gap: space.lg },
  board: { backgroundColor: colors.primary, borderRadius: 28, overflow: "hidden" },
  ghost: {
    position: "absolute",
    right: -8,
    top: -22,
    fontFamily: fonts.display,
    fontSize: 170,
    lineHeight: 190,
    letterSpacing: -8,
    color: "#326A5F",
  },
  knot: { position: "absolute", width: 68, height: 28, borderRadius: 8, backgroundColor: colors.loose, alignItems: "center", justifyContent: "center" },
  knotText: { fontFamily: fonts.monoMedium, fontSize: 13, color: colors.ink },
  tip: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    minHeight: 60,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderRadius: 16,
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: colors.accent,
  },
});
