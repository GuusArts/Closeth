import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { errorMessage, rateOutfit, type FitFeedback, type FitSwap } from "@/lib/api";
import { colors, fonts, radius, space, type } from "@/lib/theme";
import { Icon } from "./Icon";

interface Props {
  itemIds: string[];
  /** Bewaart de score bij deze outfit. */
  outfitId?: string;
  /** Alleen bij samenstellen: past de ruiltip toe. */
  onSwap?: (swap: FitSwap) => void;
}

/** Hoe goed past dit bij elkaar? Score, uitleg en ruiltip van het pasmodel. */
export function FitCard({ itemIds, outfitId, onSwap }: Props) {
  const key = [...itemIds].sort().join(",");
  const [state, setState] = useState<{ key: string; feedback?: FitFeedback; error?: string }>({ key: "" });

  useEffect(() => {
    if (key.split(",").length < 2) return;
    let cancelled = false;
    // Even wachten: tijdens het samenstellen tik je vaak een paar stukken achter elkaar aan.
    const timer = setTimeout(async () => {
      try {
        const feedback = await rateOutfit(outfitId ? { outfit_id: outfitId } : { item_ids: key.split(",") }, () => cancelled);
        if (!cancelled && feedback) setState({ key, feedback });
      } catch (err) {
        if (!cancelled) setState({ key, error: errorMessage(err) });
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [key, outfitId]);

  if (itemIds.length < 2) return null;
  const current = state.key === key ? state : undefined;

  if (!current) {
    return (
      <View style={[styles.card, styles.row]}>
        <ActivityIndicator color={colors.ink} />
        <Text style={type.small}>Kijken hoe goed dit samen past…</Text>
      </View>
    );
  }
  if (!current.feedback) {
    return (
      <View style={styles.card}>
        <Text style={type.small}>{current.error}</Text>
      </View>
    );
  }

  const f = current.feedback;
  return (
    <View style={styles.card} accessible={!onSwap} accessibilityLabel={onSwap ? undefined : f.text}>
      <View style={styles.head}>
        <Text style={styles.score}>{f.score}</Text>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={type.h2}>{f.verdict}</Text>
          <Text style={type.small}>Beter dan {f.score}% van willekeurige combinaties</Text>
        </View>
      </View>

      <View style={styles.meters}>
        <Meter label="Kleur" value={f.color} />
        <Meter label="Patroon" value={f.pattern} />
        <Meter label="Stijl" value={f.style} />
      </View>

      {f.good.map((t) => (
        <Line key={t} icon="check" text={t} />
      ))}
      {f.improve.map((t) => (
        <Line key={t} icon="warning" text={t} />
      ))}
      {f.good.length + f.improve.length === 0 && (
        <Text style={type.small}>Niets springt eruit, positief of negatief: een neutrale combinatie.</Text>
      )}

      {f.swap && (
        <Pressable
          accessibilityRole={onSwap ? "button" : undefined}
          disabled={!onSwap}
          onPress={() => onSwap?.(f.swap!)}
          style={({ pressed }) => [styles.tip, pressed && { opacity: 0.85 }]}
        >
          <Icon name="reanalyse" size={18} color={colors.accent} />
          <Text style={[type.small, { flex: 1, color: colors.ink }]}>
            {onSwap ? "Ruil voor" : "Tip: beter met"} <Text style={{ fontFamily: fonts.bodySemi }}>{f.swap.add_name}</Text>, dan wordt het{" "}
            {f.swap.score}
          </Text>
          {onSwap && <Icon name="forward" size={16} color={colors.muted} />}
        </Pressable>
      )}
    </View>
  );
}

function Meter({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.meter}>
      <Text style={type.label}>{label}</Text>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${Math.max(4, value)}%` }]} />
      </View>
    </View>
  );
}

function Line({ icon, text }: { icon: "check" | "warning"; text: string }) {
  return (
    <View style={styles.line}>
      <Icon name={icon} size={18} color={icon === "check" ? colors.primary : colors.accent} weight="regular" />
      <Text style={[type.small, { flex: 1, color: colors.inkSoft }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: space.xl,
    padding: space.lg,
    gap: space.md,
    borderRadius: radius.card,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  row: { flexDirection: "row", alignItems: "center" },
  head: { flexDirection: "row", alignItems: "center", gap: space.lg },
  score: { fontFamily: fonts.display, fontSize: 52, lineHeight: 56, color: colors.smart, minWidth: 56 },
  meters: { flexDirection: "row", gap: space.md },
  meter: { flex: 1, gap: 6 },
  track: { height: 4, borderRadius: 2, backgroundColor: colors.line, overflow: "hidden" },
  fill: { height: 4, borderRadius: 2, backgroundColor: colors.smart },
  line: { flexDirection: "row", gap: space.sm, alignItems: "flex-start" },
  tip: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.input,
    backgroundColor: colors.accentSoft,
  },
});
