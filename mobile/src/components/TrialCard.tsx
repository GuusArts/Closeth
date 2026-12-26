import { router } from "expo-router";
import { useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, FadeOut, LinearTransition, useAnimatedStyle, useSharedValue, withDelay, withSpring, ZoomIn } from "react-native-reanimated";
import { Alert } from "@/lib/alert";
import { errorMessage, formatPrice, type Judged, removeSuggestion } from "@/lib/api";
import { wardrobeChanged } from "@/lib/changes";
import { dismissJob, type Job, retryJob } from "@/lib/intake";
import { plainName } from "@/lib/names";
import { colors, fonts, radius, space, type } from "@/lib/theme";
import type { ClothingItem } from "@/lib/types";
import { opinion } from "@/lib/verdict";
import { Cutout } from "./Cutout";
import { JobTile } from "./JobTile";
import { MiniLook } from "./MiniLook";

const W = 136, H = 180;

/** Weg is echt weg: ook als er al iets van bewaard was. */
async function drop(job: Job) {
  dismissJob(job.id);
  if (!job.item) return;
  try {
    await removeSuggestion(job.item);
  } catch (err) {
    Alert.alert("Weghalen mislukt", errorMessage(err));
  }
  wardrobeChanged();
}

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
  const failed = job?.state === "failed", ready = item && (!job || job.state === "done") ? item : undefined;
  const o = ready && verdict && opinion(verdict);
  const look = (ready && verdict?.outfits[0]?.item_ids.flatMap((id) => (id === ready.id ? ready : closet.find((c) => c.id === id)) ?? [])) || [];
  // Twee zwarte jassen naast elkaar: dan zegt de naam van de winkel meer dan "Zwarte jas".
  const name = ready ? (ready.name ?? plainName(ready)) : (job?.product?.title ?? "Jouw foto"), price = ready && formatPrice(ready), shop = ready?.shop_source;
  const strange = ready && !ready.category;
  const title = failed ? "Dat ging niet goed" : strange ? "Wat is dit?" : ready ? (o?.title ?? "Even passen") : "Even strijken";
  const text = failed ? job?.error : strange ? "Ik herken er geen kleding in. Probeer een foto van alleen het stuk." : ready ? (o?.text ?? "Ik leg het naast je eigen kleren.") : "Daarna zeg ik of het bij je kast past.";
  return (
    <Animated.View layout={LinearTransition.springify().damping(18).stiffness(170).mass(1)} entering={FadeIn.duration(180)} exiting={FadeOut.duration(140)}>
      <Pressable
        accessibilityRole={failed ? "none" : "button"}
        accessibilityLabel={failed ? undefined : [name, price, title, text].filter(Boolean).join(". ")}
        accessibilityState={{ busy: !ready && !failed }}
        disabled={!ready && !failed}
        onPress={() => ready && router.push({ pathname: "/shop/[id]", params: { id: ready.id } })}
        style={({ pressed }) => [styles.card, pressed && { transform: [{ scale: 0.985 }] }]}
      >
        <View style={styles.plane}>
          {look.length >= 2 ? (
            <Lift key={look.map((i) => i.id).join()}>
              <MiniLook items={look} width={W - 14} height={H - 14} />
            </Lift>
          ) : job ? (
            <JobTile job={job} width={112} bare />
          ) : (
            ready && <Cutout item={ready} width={W - 34} height={H - 44} />
          )}
          {o?.score !== undefined && (
            <Animated.View entering={ZoomIn.delay(220).springify().damping(11).stiffness(190).mass(1)} style={styles.score}>
              <Text style={styles.scoreText}>{o.score}</Text>
            </Animated.View>
          )}
        </View>
        <View style={styles.words}>
          {best && <Text style={styles.best}>Beste koop</Text>}
          <Text style={type.h2}>{title}</Text>
          <Text style={type.bodyMedium} numberOfLines={2}>
            {name}
          </Text>
          {(price || shop) && <Text style={[type.small, { color: colors.ink }]}>{[price, shop].filter(Boolean).join(", ")}</Text>}
          <Text style={[type.small, { marginTop: 2 }]}>{text}</Text>
          {failed && job && (
            <View style={styles.actions}>
              <Pressable accessibilityRole="button" hitSlop={10} onPress={() => retryJob(job.id)}>
                <Text style={type.link}>Nog eens</Text>
              </Pressable>
              <Pressable accessibilityRole="button" hitSlop={10} onPress={() => drop(job)}>
                <Text style={type.link}>Weg</Text>
              </Pressable>
            </View>
          )}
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
