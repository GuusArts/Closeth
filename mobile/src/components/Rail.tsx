import { useEffect, useRef, useState, type ComponentRef } from "react";
import { Animated, Platform, Pressable, type ScrollView, StyleSheet, Text, View } from "react-native";
import { colors, type } from "@/lib/theme";
import type { ClothingItem } from "@/lib/types";
import { Cutout } from "./Cutout";
import { Hanger } from "./Hanger";

interface Props {
  items: ClothingItem[];
  /** Welk stuk in het midden hangt. */
  index: number;
  onIndex: (index: number) => void;
  onOpen: (item: ClothingItem) => void;
  width: number;
  height: number;
  kind: "shoulders" | "clips" | "shelf";
  /** Tekst als er nog niets hangt. */
  emptyText: string;
}

/** Een kledingrail: schuif opzij om een ander stuk te kiezen. Zonder kleding hangen er lege hangers. */
export function Rail({ items, index, onIndex, onOpen, width, height, kind, emptyText }: Props) {
  const step = Math.min(width * 0.46, height * 1.05);
  const side = (width - step) / 2;
  const [x] = useState(() => new Animated.Value(index * step));
  const [onScroll] = useState(() => Animated.event([{ nativeEvent: { contentOffset: { x } } }], { useNativeDriver: Platform.OS !== "web" }));
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const seen = useRef(index);

  // Van buitenaf verschoven ("Verras me"): mee schuiven.
  useEffect(() => {
    if (seen.current === index) return;
    seen.current = index;
    scroller.current?.scrollTo({ x: index * step, animated: true });
  }, [index, step]);

  // Zodra de rail stilhangt, telt het stuk in het midden.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const id = x.addListener(({ value }) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const next = Math.max(0, Math.min(items.length - 1, Math.round(value / step)));
        if (next === seen.current) return;
        seen.current = next;
        onIndex(next);
      }, 110);
    });
    return () => {
      clearTimeout(timer);
      x.removeListener(id);
    };
  }, [x, items.length, step, onIndex]);

  const bar = kind === "shelf" ? <View style={[styles.shelf, { top: height - 8 }]} /> : <View style={styles.rod} />;

  if (items.length === 0) {
    return (
      <View style={{ width, height }}>
        {bar}
        <View style={styles.bare}>
          {kind === "shelf"
            ? null
            : [-7, 3, 8].map((tilt, i) => (
                <View key={i} style={{ transform: [{ rotate: `${tilt}deg` }], transformOrigin: "50% 0%", opacity: 0.55 }}>
                  <Hanger kind={kind} width={width * 0.26} />
                </View>
              ))}
        </View>
        <Text style={[type.eyebrow, styles.emptyText, { top: kind === "shelf" ? height / 2 - 12 : height * 0.56 }]}>{emptyText}</Text>
      </View>
    );
  }

  const bodyTop = kind === "shelf" ? 0 : kind === "shoulders" ? 24 : 30;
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
        onScroll={onScroll}
      >
        {items.map((item, i) => {
          const range = [(i - 1) * step, i * step, (i + 1) * step];
          const turn = x.interpolate({ inputRange: range, outputRange: ["-6deg", "0deg", "6deg"], extrapolate: "clamp" });
          const scale = x.interpolate({ inputRange: range, outputRange: [0.8, 1, 0.8], extrapolate: "clamp" });
          const opacity = x.interpolate({ inputRange: range, outputRange: [0.5, 1, 0.5], extrapolate: "clamp" });
          return (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityState={{ selected: i === index }}
              accessibilityLabel={i === index ? `${item.name ?? "Kledingstuk"}, gekozen. Tik om te bekijken` : `Kies ${item.name ?? "kledingstuk"}`}
              onPress={() => (i === index ? onOpen(item) : scroller.current?.scrollTo({ x: i * step, animated: true }))}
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
                    <Hanger kind={kind} width={step * 0.66} />
                  </View>
                )}
                <Cutout
                  item={item}
                  width={step * 0.98}
                  height={height - bodyTop - (kind === "shelf" ? 8 : 10)}
                  align={kind === "shelf" ? "bottom" : "top"}
                  style={{ marginTop: bodyTop }}
                />
              </Animated.View>
            </Pressable>
          );
        })}
      </Animated.ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  rod: { position: "absolute", left: 0, right: 0, top: 0, height: 5, backgroundColor: colors.wood },
  shelf: { position: "absolute", left: 0, right: 0, height: 10, backgroundColor: colors.primaryDeep },
  hanger: { position: "absolute", top: 1, left: 0, right: 0, alignItems: "center" },
  bare: { position: "absolute", top: 1, left: 0, right: 0, flexDirection: "row", justifyContent: "space-evenly" },
  emptyText: { position: "absolute", left: 24, right: 24, textAlign: "center", color: colors.onPrimaryMuted },
});
