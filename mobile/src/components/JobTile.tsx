import { Image } from "expo-image";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { FadeOut, interpolate, LinearTransition, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from "react-native-reanimated";
import { dismissJob, type Job, retryJob } from "@/lib/intake";
import { GOOD_CUTOUT } from "@/lib/api";
import { thumb } from "@/lib/find";
import { colors, fonts, radius, type } from "@/lib/theme";
import { Cutout } from "./Cutout";
import { Hanger, type HangerKind } from "./Hanger";
import { Icon } from "./Icon";

const KIND: Record<string, HangerKind> = { bottom: "clips", accessory: "hook" };

/** Een stuk in de ophangrij: eerst je foto aan een hanger, en zodra het klaar is het uitgeknipte stuk zelf. */
export function JobTile({ job, width, bare }: { job: Job; width: number; /** Alleen het stuk aan de hanger; de tekst staat er dan naast. */ bare?: boolean }) {
  const [loaded, setLoaded] = useState(false);
  const ready = job.state === "done" && Boolean(job.item?.cutout_path), failed = job.state === "failed";
  const drop = useSharedValue(0), swing = useSharedValue(0), shown = useSharedValue(ready ? 1 : 0);

  // Komt van boven aan de roede hangen en zwaait even na.
  useEffect(() => {
    drop.set(withSpring(1, { damping: 15, stiffness: 150, mass: 1 }));
    swing.set(withSequence(withTiming(9, { duration: 140 }), withSpring(0, { damping: 3.5, stiffness: 70, mass: 0.7 })));
  }, [drop, swing]);
  // De foto verdwijnt en het stuk zelf springt tevoorschijn.
  useEffect(() => {
    // Pas wisselen als de uitsnede er echt is, anders hangt er even niets.
    if (!ready || !loaded || shown.get() === 1) return;
    shown.set(withSpring(1, { damping: 9, stiffness: 120, mass: 1 }));
    swing.set(withDelay(60, withSequence(withTiming(-7, { duration: 120 }), withSpring(0, { damping: 3.5, stiffness: 80, mass: 0.7 }))));
  }, [ready, loaded, shown, swing]);

  const hang = useAnimatedStyle(() => ({ transform: [{ translateY: (drop.value - 1) * 90 }, { rotate: `${swing.value}deg` }] }));
  const photo = useAnimatedStyle(() => ({ opacity: 1 - Math.min(1, shown.value * 1.4), transform: [{ scale: interpolate(shown.value, [0, 1], [1, 0.8]) }] }));
  const piece = useAnimatedStyle(() => ({ opacity: Math.min(1, shown.value * 1.6), transform: [{ scale: interpolate(shown.value, [0, 1], [0.72, 1]) }] }));

  const unsure = ready && job.uncertain.length > 0;
  const label = failed ? (job.item ? "Wat is dit?" : "Nog eens proberen") : ready || job.state === "done" ? (job.item?.name ?? "Hangt") : job.state === "waiting" ? "in de rij" : job.sent === 0 ? "ophangen…" : "knippen…";
  const height = width * 1.16;
  /** Niet netjes uitgeknipt: dan is een productfoto van hetzelfde stuk vaak beter. */
  const rough = ready && !job.product && (job.quality ?? 1) < GOOD_CUTOUT;
  const open = () => {
    if (failed && !job.item) return retryJob(job.id);
    if (!job.item || (!failed && job.state !== "done")) return;
    if (failed) dismissJob(job.id);
    router.push(
      job.item.owned === false
        ? { pathname: "/shop/[id]", params: { id: job.item.id } }
        : { pathname: "/item/[id]", params: { id: job.item.id, unsure: job.uncertain.join(",") } },
    );
  };
  const hanger = (
    <>
      <View style={styles.rod} />
      <Animated.View style={[{ width, height, alignItems: "center", transformOrigin: "50% 0%" }, hang]}>
        <View style={{ height: width * 0.28, opacity: ready && job.item?.category === "shoes" ? 0 : 1 }}>
          <Hanger width={width * 0.62} kind={(ready && KIND[job.item?.category ?? ""]) || "shoulders"} />
        </View>
        <Animated.View style={[styles.layer, { top: width * 0.2 }, photo]}>
          <Image source={{ uri: job.photos[0] && thumb(job.photos[0], 480) }} style={[styles.print, { width: width * 0.66, height: width * 0.82 }, failed && { opacity: 0.55 }]} contentFit="cover" transition={120} />
          {job.photos.length > 1 && (
            <View style={styles.count}>
              <Text style={styles.countText}>{job.photos.length}</Text>
            </View>
          )}
        </Animated.View>
        {job.item?.cutout_path && (
          <Animated.View style={[styles.layer, { top: width * 0.16 }, piece]}>
            <Cutout item={job.item} width={width * 0.92} height={height - width * 0.18} align="top" onShown={() => setLoaded(true)} />
          </Animated.View>
        )}
      </Animated.View>
    </>
  );
  // Naast een tekst is de kaart zelf de knop.
  if (bare) return <View pointerEvents="none" style={{ width }}>{hanger}</View>;
  return (
    <Animated.View layout={LinearTransition.springify().damping(18).stiffness(170).mass(1)} exiting={FadeOut.duration(160)} style={{ width }}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}${unsure ? ", niet zeker" : ""}${job.error ? `. ${job.error}` : ""}`} accessibilityState={{ busy: job.state === "busy" }} onPress={open} style={({ pressed }) => pressed && { opacity: 0.8 }}>
        {hanger}
        <View style={styles.caption}>
          {job.state === "busy" && <ActivityIndicator size="small" color={colors.muted} style={{ transform: [{ scale: 0.75 }] }} />}
          {unsure && <View style={styles.unsure} />}
          {failed && <Icon name={job.item ? "edit" : "reanalyse"} size={15} color={colors.ink} weight="bold" />}
          <Text style={[ready || failed ? type.bodyMedium : type.small, { flexShrink: 1, fontSize: 14, lineHeight: 18, textAlign: "center" }]} numberOfLines={ready ? 2 : 1}>
            {label}
          </Text>
        </View>
        {failed && job.error && (
          <Text style={[type.small, { color: colors.muted, textAlign: "center" }]} numberOfLines={3}>
            {job.error}
          </Text>
        )}
      </Pressable>
      {rough && job.item && (
        <Pressable accessibilityRole="button" hitSlop={6} onPress={() => router.push({ pathname: "/item/[id]", params: { id: job.item!.id, zoek: "1" } })} style={styles.better}>
          <Text style={[type.link, { fontSize: 13, lineHeight: 18 }]}>Betere foto</Text>
        </Pressable>
      )}
      {failed && (
        <Pressable accessibilityRole="button" accessibilityLabel="Uit de rij halen" hitSlop={8} onPress={() => dismissJob(job.id)} style={styles.drop}>
          <Icon name="close" size={14} color={colors.ink} weight="bold" />
        </Pressable>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // Loopt door tot de rand van het scherm, zodat een rij aan één roede hangt.
  rod: { position: "absolute", top: 0, left: -600, right: -600, height: 1, backgroundColor: colors.ink },
  layer: { position: "absolute", alignItems: "center" },
  print: { borderRadius: radius.sm, backgroundColor: colors.surface },
  count: { position: "absolute", right: -9, bottom: -9, minWidth: 26, height: 26, borderRadius: 13, backgroundColor: colors.ink, alignItems: "center", justifyContent: "center" },
  countText: { fontFamily: fonts.bodySemi, fontSize: 13, color: colors.onInk },
  caption: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, paddingHorizontal: 2 },
  unsure: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.thread },
  better: { minHeight: 32, alignItems: "center", justifyContent: "center", marginTop: -8 },
  drop: { position: "absolute", right: 2, top: 14, width: 30, height: 30, borderRadius: 15, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
});
