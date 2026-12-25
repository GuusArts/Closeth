import { useEffect, useRef, useState, type ComponentRef } from "react";
import { Animated, Platform, Pressable, type ScrollView, StyleSheet, Text, View } from "react-native";
import { click, tick } from "@/lib/feel";
import { GROUPS, LABELS, type RackGrid, type Spot } from "@/lib/rack";
import { colors, fonts, PAGE, type } from "@/lib/theme";
import type { ClothingItem } from "@/lib/types";
import { Cutout } from "./Cutout";
import { Hanger } from "./Hanger";
import { Icon } from "./Icon";

/** Zoveel zakt het stuk onder de roede. */
export const BODY_TOP = { shelf: 8, shoulders: 21, clips: 21, hook: 17 } as const;
/** Breedte van de hanger, als deel van de baan. */
export const HANGER = { shoulders: 0.6, clips: 0.56, hook: 0.5 } as const;

interface Props {
  spot: Spot;
  grid: RackGrid;
  width: number;
  /** null is een lege hanger: dat stuk doet even niet mee. */
  items: (ClothingItem | null)[];
  /** Welk stuk in het midden hangt. */
  index: number;
  /** Een ander stuk kwam in het midden te hangen. */
  onPick: (item: ClothingItem | null) => void;
  onOpen: (item: ClothingItem) => void;
  /** Vastgezet: dit stuk blijft hangen als de rest wisselt. */
  pinned?: boolean;
  onPin: () => void;
  /** Tik op een lege rail om er iets aan te hangen. */
  onFill?: () => void;
  /** Bij "Verras me" schuiven de rails kort na elkaar, in milliseconden. */
  delay?: number;
}

/** Eén kledinggroep aan een eigen rail: links de naam, rechts schuif je opzij om een ander stuk te kiezen. */
export function Rail({ spot, grid, width, items, index, onPick, onOpen, pinned, onPin, onFill, delay = 0 }: Props) {
  const { label, hang: kind, empty } = GROUPS[spot];
  const { height } = grid.rows[spot], step = grid.col, side = grid.x - LABELS;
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

  const bodyTop = BODY_TOP[kind];
  const current = items[index], real = items.filter(Boolean), nth = current ? real.indexOf(current) + 1 : 0;

  if (items.length === 0) {
    return (
      <View style={{ width, height }}>
        <View style={styles.rod} />
        <View style={styles.label}>
          <Text style={styles.name}>{label}</Text>
        </View>
        {kind !== "shelf" && (
          <View style={{ position: "absolute", left: grid.x, width: step, alignItems: "center" }}>
            <Hanger kind={kind} width={step * HANGER[kind]} color={colors.muted} />
          </View>
        )}
        {onFill && (
          <Pressable accessibilityRole="button" onPress={onFill} style={({ pressed }) => [styles.fill, { left: grid.x + 18 }, pressed && { opacity: 0.6 }]}>
            <Text style={type.link}>{empty}</Text>
          </Pressable>
        )}
      </View>
    );
  }

  return (
    <View style={{ width, height }}>
      <Animated.ScrollView
        ref={scroller}
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={step}
        decelerationRate="fast"
        contentOffset={{ x: index * step, y: 0 }}
        style={{ position: "absolute", left: LABELS, right: 0, top: 0, height }}
        contentContainerStyle={{ paddingHorizontal: side }}
        scrollEventThrottle={16}
        scrollEnabled={!pinned}
        onScroll={onScroll}
      >
        {items.map((item, i) => {
          const range = [(i - 1) * step, (i - 0.5) * step, i * step, (i + 0.5) * step, (i + 1) * step], ends = [range[0], range[2], range[4]];
          // Zwaait onderweg even mee en hangt daarna weer recht.
          const turn = x.interpolate({ inputRange: range, outputRange: ["0deg", "-5deg", "0deg", "5deg", "0deg"], extrapolate: "clamp" });
          const scale = x.interpolate({ inputRange: ends, outputRange: [0.76, 1, 0.76], extrapolate: "clamp" });
          const opacity = x.interpolate({ inputRange: ends, outputRange: [0.36, 1, 0.36], extrapolate: "clamp" });
          const shift = x.interpolate({ inputRange: ends, outputRange: [-step * 0.07, 0, step * 0.07], extrapolate: "clamp" });
          return (
            <Pressable
              key={item?.id ?? "leeg"}
              accessibilityRole="button"
              accessibilityState={{ selected: i === index }}
              accessibilityLabel={!item ? `Zonder ${label.toLowerCase()}` : i === index ? `${item.name ?? "Kledingstuk"}, gekozen. Tik om te bekijken` : `Kies ${item.name ?? "kledingstuk"}`}
              onPress={() => {
                if (i !== index && pinned) return;
                if (i !== index) scroller.current?.scrollTo({ x: i * step, animated: true });
                else if (item) onOpen(item);
              }}
              style={{ width: step, height }}
            >
              <Animated.View
                style={{ width: step, height, alignItems: "center", opacity, transform: [{ translateX: shift }, { rotate: turn }, { scale }], transformOrigin: kind === "shelf" ? "50% 100%" : "50% 0%" }}
              >
                {kind !== "shelf" && (item || kind !== "hook") && (
                  <View style={styles.hanger}>
                    <Hanger kind={kind} width={step * HANGER[kind]} />
                  </View>
                )}
                {item && <Cutout item={item} width={step * 0.94} height={height - bodyTop - (kind === "shelf" ? 1 : 8)} align={kind === "shelf" ? "bottom" : "top"} later={Math.abs(i - index) > 1} style={{ marginTop: bodyTop }} />}
                {!item && <Text style={[styles.count, { marginTop: height / 2 - 9 }]}>geen</Text>}
              </Animated.View>
            </Pressable>
          );
        })}
      </Animated.ScrollView>
      <View style={styles.rod} />
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: pinned }}
        accessibilityLabel={!current ? `${label}: doet niet mee` : pinned ? `${label} losmaken` : `${label} vastzetten, dan wisselt alleen de rest`}
        disabled={!current}
        onPress={() => {
          click();
          onPin();
        }}
        style={({ pressed }) => [styles.label, { height }, pressed && { opacity: 0.55 }]}
      >
        <Text style={styles.name} numberOfLines={1} maxFontSizeMultiplier={1.1}>
          {label}
        </Text>
        <View style={styles.state}>
          {current && <Icon name="pin" size={15} color={pinned ? colors.thread : colors.muted} weight={pinned ? "fill" : "regular"} />}
          <Text style={[styles.count, pinned && { fontFamily: fonts.bodySemi, color: colors.threadText }]} maxFontSizeMultiplier={1.1}>
            {pinned ? "vast" : current ? `${nth} van ${real.length}` : "geen"}
          </Text>
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  rod: { position: "absolute", left: 0, right: 0, top: 0, height: 1, backgroundColor: colors.ink },
  hanger: { position: "absolute", top: 0, left: 0, right: 0, alignItems: "center" },
  label: { position: "absolute", left: 0, top: 0, width: LABELS + 8, paddingLeft: PAGE, paddingTop: 11, gap: 3 },
  name: { fontFamily: fonts.bodySemi, fontSize: 14, lineHeight: 19, color: colors.ink },
  state: { flexDirection: "row", alignItems: "center", gap: 3, marginLeft: -1 },
  count: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.muted },
  fill: { position: "absolute", right: PAGE, bottom: 6, minHeight: 44, justifyContent: "center" },
});
