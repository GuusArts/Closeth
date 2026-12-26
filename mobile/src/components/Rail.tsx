import { useCallback, useEffect, useRef, useState, type ComponentRef } from "react";
import { Animated, Platform, Pressable, type ScrollView, StyleSheet, Text, View, type ViewStyle } from "react-native";
import { click, tick } from "@/lib/feel";
import { swayOf } from "@/lib/fabric";
import { GROUPS, type RackGrid, type Spot } from "@/lib/rack";
import { plainName } from "@/lib/names";
import { colors, fonts, PAGE, type } from "@/lib/theme";
import type { ClothingItem } from "@/lib/types";
import { Cutout } from "./Cutout";
import { Hanger } from "./Hanger";
import { Icon } from "./Icon";

/** Zoveel zakt het stuk onder de roede. */
export const BODY_TOP = { shelf: 8, shoulders: 21, clips: 21, hook: 17 } as const;
/** Breedte van de hanger, als deel van de baan. */
export const HANGER = { shoulders: 0.56, clips: 0.46, hook: 0.42 } as const;
/** Breedte die een stuk hoogstens krijgt, als deel van de baan. Schoenen blijven zo in verhouding met de broek erboven. */
export const FILL = { shoulders: 0.92, clips: 0.92, hook: 0.7, shelf: 0.68 } as const;
/** Zo klein hangt wat je niet gekozen hebt. */
const SMALL = 0.76;

/** In de browser bestaat snapToInterval niet; daar laat CSS elk stuk precies in het midden tot stilstand komen. */
const SNAP = (Platform.OS === "web" ? { rail: { scrollSnapType: "x mandatory" }, item: { scrollSnapAlign: "center" } } : {}) as { rail?: ViewStyle; item?: ViewStyle };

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

/** Eén kledinggroep aan een eigen rail over de volle breedte: schuif opzij om een ander stuk in het midden te hangen. Wat je niet kiest hangt lager, onder de naam en het aantal. */
export function Rail({ spot, grid, width, items, index, onPick, onOpen, pinned, onPin, onFill, delay = 0 }: Props) {
  const { label, hang: kind, empty } = GROUPS[spot];
  const { height } = grid.rows[spot], step = grid.col;
  const drop = GROUPS[spot].hang === "shelf" ? 0 : Math.min(28, height * (1 - SMALL));
  const [x] = useState(() => new Animated.Value(index * step));
  const [onScroll] = useState(() => Animated.event([{ nativeEvent: { contentOffset: { x } } }], { useNativeDriver: Platform.OS !== "web" }));
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const seen = useRef(index);
  const count = useRef(items.length);
  const moved = useRef(0);
  /** Hier schuift de rail zelf naartoe. Tot hij er is, telt wat er onderweg in het midden hangt niet als keuze. */
  const goal = useRef<number | null>(null);
  const free = () => {
    goal.current = null;
  };
  const list = useRef(items);
  useEffect(() => {
    list.current = items;
  }, [items]);
  const [wave] = useState(() => new Animated.Value(0));
  const after = wave.interpolate({ inputRange: [-10, 10], outputRange: ["-10deg", "10deg"] });
  /** Net in het midden komen te hangen: het stuk zwaait nog even na, zoals zijn stof dat doet. */
  const flutter = useCallback(
    (item: ClothingItem | null, way: number) => {
      if (!item || kind === "shelf") return;
      const { deg, stiffness, damping } = swayOf(item.fabric);
      // Een zetje vanuit stilstand, zodat het vloeiend begint.
      wave.setValue(0);
      Animated.spring(wave, { toValue: 0, velocity: way * deg * Math.sqrt(stiffness), stiffness, damping, mass: 1, useNativeDriver: Platform.OS !== "web" }).start();
    },
    [wave, kind],
  );

  // Op het web telt contentOffset niet mee; daar meteen naar het gekozen stuk. Ook als het scherm van maat verandert.
  useEffect(() => {
    if (Platform.OS === "web") scroller.current?.scrollTo({ x: seen.current * step, animated: false });
  }, [step]);

  // Van buitenaf verschoven ("Verras me"): meeschuiven. Kwam er een stuk bij, dan schuift alles
  // een plek op en moet hetzelfde stuk gewoon in het midden blijven hangen.
  useEffect(() => {
    const grown = count.current !== items.length;
    count.current = items.length;
    if (!grown && seen.current === index) return;
    const way = index > seen.current ? 1 : -1;
    let settling: ReturnType<typeof setTimeout> | undefined;
    seen.current = index;
    goal.current = index;
    if (grown) {
      // Een browser houdt bij een extra stuk het oude in het midden; wij willen het gekozen stuk daar.
      const put = () => scroller.current?.scrollTo({ x: index * step, animated: false });
      put();
      const again = setTimeout(put, 60);
      const last = setTimeout(() => {
        put();
        goal.current = null;
      }, 260);
      return () => {
        clearTimeout(again);
        clearTimeout(last);
      };
    }
    const timer = setTimeout(() => {
      scroller.current?.scrollTo({ x: index * step, animated: true });
      tick();
      settling = setTimeout(() => flutter(list.current[index], way), 330);
    }, delay);
    // Gleed het rek buiten beeld (bijvoorbeeld achter het 3D-scherm), dan kan het schuiven halverwege zijn blijven steken.
    const check = setTimeout(() => {
      goal.current = null;
      if (seen.current === index && Date.now() - moved.current > 150) scroller.current?.scrollTo({ x: index * step, animated: false });
    }, delay + 900);
    return () => {
      clearTimeout(timer);
      clearTimeout(settling);
      clearTimeout(check);
    };
  }, [index, step, items.length, delay, flutter]);

  // Zodra de rail stilhangt, telt het stuk in het midden.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const id = x.addListener(({ value }) => {
      moved.current = Date.now();
      clearTimeout(timer);
      timer = setTimeout(() => {
        const next = Math.max(0, Math.min(items.length - 1, Math.round(value / step)));
        if (goal.current !== null) {
          if (goal.current === next) goal.current = null;
          return;
        }
        if (next === seen.current) return;
        const from = seen.current;
        seen.current = next;
        tick();
        onPick(items[next]);
        flutter(items[next], next > from ? 1 : -1);
      }, 110);
    });
    return () => {
      clearTimeout(timer);
      x.removeListener(id);
    };
  }, [x, items, step, onPick, flutter]);

  const bodyTop = BODY_TOP[kind];
  const current = items[index], real = items.filter(Boolean), nth = current ? real.indexOf(current) + 1 : 0;

  if (items.length === 0) {
    return (
      <View style={{ width, height }}>
        <View style={styles.rod} />
        {onFill ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${empty}. Hang er een op`} onPress={onFill} style={({ pressed }) => [styles.bare, pressed && { opacity: 0.55 }]}>
            <Text style={[type.tag, styles.bareName]} maxFontSizeMultiplier={1.1}>
              {label}
            </Text>
            <View style={[styles.barePlus, { left: grid.mid - PLUS / 2 }]}>
              <Icon name="add" size={15} color={colors.thread} weight="bold" />
            </View>
            <Text style={[type.tag, styles.bareText, { left: grid.x + grid.col + 12 }]} numberOfLines={2} maxFontSizeMultiplier={1.1}>
              {empty}
            </Text>
          </Pressable>
        ) : (
          <>
            <View style={[styles.corner, styles.label]}>
              <Text style={[type.tag, styles.tag]}>{label}</Text>
            </View>
            {kind !== "shelf" && (
              <View style={{ position: "absolute", left: grid.x, width: step, alignItems: "center" }}>
                <Hanger kind={kind} width={step * HANGER[kind]} color={colors.muted} />
              </View>
            )}
          </>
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
        style={[{ position: "absolute", left: 0, right: 0, top: 0, height }, SNAP.rail]}
        contentContainerStyle={{ paddingHorizontal: grid.x }}
        scrollEventThrottle={16}
        scrollEnabled={!pinned}
        onScroll={onScroll}
        onTouchStart={free}
        onScrollBeginDrag={free}
      >
        {items.map((item, i) => {
          // Satijn zwaait ver en lang na, leer beweegt nauwelijks.
          const sway = swayOf(item?.fabric);
          const range = [(i - 1) * step, (i - 0.5) * step, i * step, (i + 0.5) * step, (i + 1) * step], ends = [range[0], range[2], range[4]];
          // Zwaait onderweg even mee en hangt daarna weer recht.
          const turn = x.interpolate({ inputRange: range, outputRange: ["0deg", `-${sway.deg}deg`, "0deg", `${sway.deg}deg`, "0deg"], extrapolate: "clamp" });
          const scale = x.interpolate({ inputRange: ends, outputRange: [SMALL, 1, SMALL], extrapolate: "clamp" });
          const opacity = x.interpolate({ inputRange: ends, outputRange: [0.36, 1, 0.36], extrapolate: "clamp" });
          const shift = x.interpolate({ inputRange: ends, outputRange: [-step * 0.07, 0, step * 0.07], extrapolate: "clamp" });
          const low = x.interpolate({ inputRange: ends, outputRange: [drop, 0, drop], extrapolate: "clamp" });
          const cord = x.interpolate({ inputRange: ends, outputRange: [1, 0, 1], extrapolate: "clamp" });
          return (
            <Pressable
              key={item?.id ?? "leeg"}
              accessibilityRole="button"
              accessibilityState={{ selected: i === index }}
              accessibilityLabel={!item ? `Zonder ${label.toLowerCase()}` : i === index ? `${plainName(item)}, gekozen. Tik om te bekijken` : `Kies ${plainName(item).toLowerCase()}`}
              onPress={() => {
                if (i !== index && pinned) return;
                free();
                if (i !== index) scroller.current?.scrollTo({ x: i * step, animated: true });
                else if (item) onOpen(item);
              }}
              style={[{ width: step, height }, SNAP.item]}
            >
              <Animated.View
                style={{ width: step, height, alignItems: "center", opacity, transform: [{ translateX: shift }, { translateY: low }, { rotate: turn }, ...(i === index ? [{ rotate: after }] : []), { scale }], transformOrigin: kind === "shelf" ? "50% 100%" : "50% 0%" }}
              >
                {drop > 0 && (item || kind !== "hook") && <Animated.View style={[styles.cord, { left: step / 2 - 0.75, top: -drop / SMALL, height: drop / SMALL + 1, transform: [{ scaleY: cord }] }]} />}
                {kind !== "shelf" && (item || kind !== "hook") && (
                  <View style={styles.hanger}>
                    <Hanger kind={kind} width={step * HANGER[kind]} />
                  </View>
                )}
                {item && <Cutout item={item} width={step * FILL[kind]} height={height - bodyTop - (kind === "shelf" ? 1 : 8)} align={kind === "shelf" ? "bottom" : "top"} later={Math.abs(i - index) > 1} style={{ marginTop: bodyTop }} />}
                {!item && <Text style={[type.small, { marginTop: height / 2 - 9 }]}>geen</Text>}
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
        style={({ pressed }) => [styles.corner, styles.label, pressed && { opacity: 0.55 }]}
      >
        <Text style={[type.tag, styles.tag]} numberOfLines={1} maxFontSizeMultiplier={1.1}>
          {label}
        </Text>
      </Pressable>
      <Pressable
        accessible={false}
        disabled={!current}
        onPress={() => {
          click();
          onPin();
        }}
        style={({ pressed }) => [styles.corner, styles.state, pressed && { opacity: 0.55 }]}
      >
        <View style={[styles.tag, styles.count]}>
          <Text style={[type.tag, pinned && { fontFamily: fonts.bodySemi, color: colors.threadText }]} maxFontSizeMultiplier={1.1}>
            {pinned ? "vast" : current ? `${nth}/${real.length}` : "geen"}
          </Text>
          {current && <Icon name="pin" size={13} color={pinned ? colors.thread : colors.muted} weight={pinned ? "fill" : "regular"} />}
        </View>
      </Pressable>
    </View>
  );
}

const PLUS = 30;

const styles = StyleSheet.create({
  rod: { position: "absolute", left: 0, right: 0, top: 0, height: 1, backgroundColor: colors.ink },
  hanger: { position: "absolute", top: 0, left: 0, right: 0, alignItems: "center" },
  cord: { position: "absolute", width: 1.5, backgroundColor: colors.ink, transformOrigin: "50% 100%" },
  corner: { position: "absolute", top: 1, width: 92, height: 44 },
  label: { left: 0, paddingLeft: PAGE - 3, alignItems: "flex-start" },
  state: { right: 0, paddingRight: PAGE - 3, alignItems: "flex-end" },
  // Wit erachter, tot aan de roede: het koordje van een stuk dat lager hangt loopt er dan achterlangs.
  tag: { paddingTop: 5, paddingHorizontal: 3, backgroundColor: colors.bg },
  count: { flexDirection: "row", alignItems: "center", gap: 3 },
  // Net als de regel Erbij: naam links, plus tussen de draden, en rechts wat er mist. Zo loopt er geen draad door de tekst.
  bare: { flex: 1, justifyContent: "center" },
  bareName: { position: "absolute", left: PAGE },
  barePlus: { position: "absolute", width: PLUS, height: PLUS, borderRadius: PLUS / 2, borderWidth: 2.5, borderColor: colors.thread, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center" },
  bareText: { position: "absolute", right: PAGE, textAlign: "right" },
});
