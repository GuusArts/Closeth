import { router } from "expo-router";
import { useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, FadeOut, LinearTransition, useAnimatedStyle, useSharedValue, withDelay, withSpring, ZoomIn } from "react-native-reanimated";
import { formatPrice, type Judged } from "@/lib/api";
import { dismissJob, type Job, retryJob } from "@/lib/intake";
import { plainName } from "@/lib/names";
import { colors, fonts, radius, space, type } from "@/lib/theme";
import type { ClothingItem } from "@/lib/types";
import { opinion } from "@/lib/verdict";
import { Cutout } from "./Cutout";
import { JobTile } from "./JobTile";
import { MiniLook } from "./MiniLook";

const W = 136, H = 180;

interface Props {
  item?: ClothingItem;
  /** Zolang het nog uitgeknipt wordt. */
  job?: Job;
  verdict?: Judged;
  /** Je eigen kast, om de outfit mee te laten zien. */
  closet: ClothingItem[];
  /** De beste koop van alles wat er op proef hangt. */
  best?: boolean;
}

/** Een stuk op proef: hoe het staat bij je eigen kleren, en of je het zou moeten kopen. */
export function TrialCard({ item, job, verdict, closet, best }: Props) {
  const busy = job && job.state !== "done", failed = job?.state === "failed";
  if (busy || !item) {
    const title = job?.product?.title ?? "Jouw foto";
    return (
      <Animated.View layout={LinearTransition.springify().damping(18).stiffness(170).mass(1)} exiting={FadeOut.duration(140)} style={styles.card}>
        <View style={styles.plane}>{job && <JobTile job={job} width={112} bare />}</View>
        <View style={styles.words}>
          <Text style={type.h2}>{failed ? "Dat ging niet goed" : "Even strijken"}</Text>
          <Text style={type.bodyMedium} numberOfLines={2}>
            {title}
          </Text>
          <Text style={type.small}>{failed ? job?.error : "Daarna zeg ik of het bij je kast past."}</Text>
          {failed && job && (
            <View style={styles.actions}>
              <Pressable accessibilityRole="button" hitSlop={10} onPress={() => retryJob(job.id)}>
                <Text style={type.link}>Nog eens</Text>
              </Pressable>
              <Pressable accessibilityRole="button" hitSlop={10} onPress={() => dismissJob(job.id)}>
                <Text style={type.link}>Weg</Text>
              </Pressable>
            </View>
          )}
        </View>
      </Animated.View>
    );
  }

  const o = verdict && opinion(verdict), look = verdict?.outfits[0]?.item_ids.flatMap((id) => (id === item.id ? item : closet.find((c) => c.id === id)) ?? []) ?? [];
  // Twee zwarte jassen naast elkaar: dan zegt de naam van de winkel meer dan "Zwarte jas".
  const price = formatPrice(item), name = item.name ?? plainName(item);
  return (
    <Animated.View layout={LinearTransition.springify().damping(18).stiffness(170).mass(1)} entering={FadeIn.duration(180)} exiting={FadeOut.duration(140)}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[name, price, o?.title, o?.text].filter(Boolean).join(". ")}
        onPress={() => router.push({ pathname: "/shop/[id]", params: { id: item.id } })}
        style={({ pressed }) => [styles.card, pressed && { transform: [{ scale: 0.985 }] }]}
      >
        <View style={styles.plane}>
          {look.length >= 2 ? (
            <Lift key={look.map((i) => i.id).join()}>
              <MiniLook items={look} width={W - 14} height={H - 14} />
            </Lift>
          ) : (
            <Cutout item={item} width={W - 34} height={H - 44} />
          )}
          {o?.score !== undefined && (
            <Animated.View entering={ZoomIn.delay(220).springify().damping(11).stiffness(190).mass(1)} style={styles.score}>
              <Text style={styles.scoreText}>{o.score}</Text>
            </Animated.View>
          )}
        </View>
        <View style={styles.words}>
          {best && <Text style={styles.best}>Beste koop</Text>}
          <Text style={type.h2}>{o?.title ?? "Even passen"}</Text>
          <Text style={type.bodyMedium} numberOfLines={2}>
            {name}
          </Text>
          {(price || item.shop_source) && <Text style={[type.small, { color: colors.ink }]}>{[price, item.shop_source].filter(Boolean).join(", ")}</Text>}
          <Text style={[type.small, { marginTop: 2 }]}>{o?.text ?? "Ik leg het naast je eigen kleren."}</Text>
        </View>
      </Pressable>
    </Animated.View>
  );
}

/** De outfit veert op zijn plek zodra het oordeel er is. */
function Lift({ children }: { children: React.ReactNode }) {
  const up = useSharedValue(0);
  useEffect(() => {
    up.set(withDelay(40, withSpring(1, { damping: 12, stiffness: 150, mass: 0.8 })));
  }, [up]);
  const style = useAnimatedStyle(() => ({ opacity: Math.min(1, up.value * 1.6), transform: [{ translateY: (1 - up.value) * 16 }, { scale: 0.94 + up.value * 0.06 }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  card: { flexDirection: "row", gap: space.lg, alignItems: "center" },
  plane: { width: W, height: H, borderRadius: radius.card, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  words: { flex: 1, gap: 3 },
  actions: { flexDirection: "row", gap: space.xl, marginTop: space.xs },
  best: { fontFamily: fonts.bodySemi, fontSize: 13, lineHeight: 18, color: colors.threadText },
  score: { position: "absolute", left: 8, bottom: 8, minWidth: 36, height: 36, paddingHorizontal: 6, borderRadius: 18, backgroundColor: colors.thread, alignItems: "center", justifyContent: "center" },
  scoreText: { fontFamily: fonts.bodySemi, fontSize: 15, lineHeight: 20, color: colors.onInk },
});
