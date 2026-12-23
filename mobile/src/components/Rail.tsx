import { useEffect, useRef, useState, type ComponentRef } from "react";
import { Animated, Platform, Pressable, type ScrollView, StyleSheet, Text, View } from "react-native";
import { click, tick } from "@/lib/feel";
import { colors, type } from "@/lib/theme";
import type { ClothingItem } from "@/lib/types";
import { Cutout } from "./Cutout";
import { Hanger, type HangerKind } from "./Hanger";
import { SafetyPin } from "./SafetyPin";

interface Props {
  /** null is een lege hanger: dat stuk doet even niet mee. */
  items: (ClothingItem | null)[];
  /** Welk stuk in het midden hangt. */
  index: number;
  /** Een ander stuk kwam in het midden te hangen. */
  onPick: (item: ClothingItem | null) => void;
  onOpen: (item: ClothingItem) => void;
  width: number;
  height: number;
  kind: HangerKind | "shelf";
  /** Tekst als er nog niets hangt. */
  emptyText: string;
  /** Tekst bij de lege hanger. */
  noneText?: string;
  /** Vastgespeld: dit stuk blijft hangen als de rest wisselt. */
  pinned?: boolean;
  onPin?: () => void;
  /** Aan welke kant de speld zit. */
  pinSide?: "left" | "right";
  /** Bij "Verras me" schuiven de rails kort na elkaar, in milliseconden. */
  delay?: number;
}

/** Een kledingrail: schuif opzij om een ander stuk te kiezen. Zonder kleding hangen er lege hangers. */
export function Rail({ items, index, onPick, onOpen, width, height, kind, emptyText, noneText, pinned, onPin, pinSide = "left", delay = 0 }: Props) {
  const step = Math.round(width * 0.86);
  const side = (width - step) / 2;
  const [x] = useState(() => new Animated.Value(index * step));
  const [onScroll] = useState(() => Animated.event([{ nativeEvent: { contentOffset: { x } } }], { useNativeDriver: Platform.OS !== "web" }));
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const seen = useRef(index);
  const count = useRef(items.length);

  // Op het web telt contentOffset niet mee; daar meteen naar het gekozen stuk.
  const start = useRef(index * step);
  useEffect(() => {
    if (Platform.OS === "web") scroller.current?.scrollTo({ x: start.current, animated: false });
  }, []);

  // Van buitenaf verschoven ("Verras me"): meeschuiven. Kwam er een stuk bij, dan schuift alles
  // een plek op en moet hetzelfde stuk gewoon in het midden blijven hangen.
  useEffect(() => {
    const grown = count.current !== items.length;
    count.current = items.length;
    if (seen.current === index) return;
    seen.current = index;
    if (grown) return scroller.current?.scrollTo({ x: index * step, animated: false });
    const timer = setTimeout(() => {
      scroller.current?.scrollTo({ x: index * step, animated: true });
      tick();
    }, delay);
    return () => clearTimeout(timer);
  }, [index, step, items.length, delay]);

  // Zodra de rail stilhangt, telt het stuk in het midden.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const id = x.addListener(({ value }) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const next = Math.max(0, Math.min(items.length - 1, Math.round(value / step)));
        if (next === seen.current) return;
        seen.current = next;
        tick();
        onPick(items[next]);
      }, 110);
    });
    return () => {
      clearTimeout(timer);
      x.removeListener(id);
    };
  }, [x, items, step, onPick]);

  const bar = kind === "shelf" ? <View style={[styles.shelf, { top: height - 8 }]} /> : <View style={styles.rod} />;

  if (items.length === 0) {
    return (
      <View style={{ width, height }}>
        {bar}
        <View style={styles.bare}>
          {kind === "shelf"
            ? null
            : [-5, 6].map((tilt, i) => (
                <View key={i} style={{ transform: [{ rotate: `${tilt}deg` }], transformOrigin: "50% 0%", opacity: 0.55 }}>
                  <Hanger kind={kind} width={width * 0.42} />
                </View>
              ))}
        </View>
        <Text style={[type.eyebrow, styles.emptyText, { top: kind === "shelf" ? height / 2 - 12 : height * 0.56 }]}>{emptyText}</Text>
      </View>
    );
  }

  const bodyTop = { shelf: 0, shoulders: 24, clips: 30, hook: 32 }[kind];
  const hanger = step * (kind === "clips" ? 0.6 : 0.66);
  return (
    <View style={{ width, height }}>
      {bar}
      <Animated.ScrollView
        ref={scroller}
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={step}
        decelerationRate="fast"
        contentOffset={{ x: index * step, y: 0 }}
        contentContainerStyle={{ paddingHorizontal: side }}
        scrollEventThrottle={16}
        scrollEnabled={!pinned}
        onScroll={onScroll}
      >
        {items.map((item, i) => {
          const range = [(i - 1) * step, i * step, (i + 1) * step];
          const turn = x.interpolate({ inputRange: range, outputRange: ["-6deg", "0deg", "6deg"], extrapolate: "clamp" });
          const scale = x.interpolate({ inputRange: range, outputRange: [0.8, 1, 0.8], extrapolate: "clamp" });
          const opacity = x.interpolate({ inputRange: range, outputRange: [0.35, 1, 0.35], extrapolate: "clamp" });
          return (
            <Pressable
              key={item?.id ?? "leeg"}
              accessibilityRole="button"
              accessibilityState={{ selected: i === index }}
              accessibilityLabel={!item ? noneText : i === index ? `${item.name ?? "Kledingstuk"}, gekozen. Tik om te bekijken` : `Kies ${item.name ?? "kledingstuk"}`}
              onPress={() => {
                if (i !== index && pinned) return;
                if (i !== index) scroller.current?.scrollTo({ x: i * step, animated: true });
                else if (item) onOpen(item);
              }}
              style={{ width: step, height }}
            >
              <Animated.View
                style={{
                  width: step,
                  height,
                  alignItems: "center",
                  opacity,
                  transform: [{ rotate: turn }, { scale }],
                  transformOrigin: kind === "shelf" ? "50% 100%" : "50% 0%",
                }}
              >
                {kind !== "shelf" && (
                  <View style={styles.hanger}>
                    <Hanger kind={kind} width={hanger} />
                  </View>
                )}
                {item ? (
                  <Cutout
                    item={item}
                    width={step * (kind === "hook" ? 0.8 : 0.98)}
                    height={height - bodyTop - (kind === "shelf" ? 8 : 10)}
                    align={kind === "shelf" ? "bottom" : "top"}
                    style={{ marginTop: bodyTop }}
                  />
                ) : (
                  <Text style={[type.eyebrow, styles.none]}>{noneText}</Text>
                )}
              </Animated.View>
            </Pressable>
          );
        })}
      </Animated.ScrollView>
      {onPin && items[index] && (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: pinned }}
          accessibilityLabel={pinned ? "Speld losmaken" : `${items[index]?.name ?? "Dit stuk"} vastspelden, dan wisselt alleen de rest`}
          onPress={() => {
            click();
            onPin();
          }}
          style={({ pressed }) => [styles.pin, pinSide === "left" ? { left: 0 } : { right: 0 }, kind === "shelf" && { top: undefined, bottom: 14 }, pressed && { transform: [{ scale: 0.88 }] }]}
        >
          <SafetyPin closed={Boolean(pinned)} />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  rod: { position: "absolute", left: 0, right: 0, top: 0, height: 5, backgroundColor: colors.wood },
  shelf: { position: "absolute", left: 0, right: 0, height: 10, backgroundColor: colors.primaryDeep },
  hanger: { position: "absolute", top: 1, left: 0, right: 0, alignItems: "center" },
  pin: { position: "absolute", top: 8, width: 46, height: 46, alignItems: "center", justifyContent: "center" },
  bare: { position: "absolute", top: 1, left: 0, right: 0, flexDirection: "row", justifyContent: "space-evenly" },
  none: { marginTop: 66, color: colors.onPrimaryMuted },
  emptyText: { position: "absolute", left: 16, right: 16, textAlign: "center", color: colors.onPrimaryMuted },
});
