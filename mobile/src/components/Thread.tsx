import { useEffect } from "react";
import { StyleSheet } from "react-native";
import Animated, { useAnimatedProps, useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { colors } from "@/lib/theme";

/** Een plek waar de draad een stuk vasthoudt, links en rechts even hoog. */
export interface Knot {
  key: string;
  y: number;
  pinned?: boolean;
}

/** Vanaf deze score hangt de draad kaarsrecht. */
const TAUT = 78;
/** Verder dan dit bolt hij nooit uit. */
const LOOSE = 26;
const slackOf = (score: number) => Math.min(LOOSE, Math.max(0, TAUT - score) * 0.5);

/** Beide draden tussen twee rails: dezelfde boog, gespiegeld rond het midden. */
function span(mid: number, half: number, a: number, b: number, slack: number): string {
  "worklet";
  const len = b - a;
  let d = "";
  for (const side of [-1, 1]) {
    const edge = mid + side * half, out = edge + side * slack;
    d += `M${edge} ${a}C${out} ${a + len * 0.3} ${out} ${a + len * 0.7} ${edge} ${b}`;
  }
  return d;
}

/** Vanaf de onderste rail lopen de twee naar elkaar toe, tot in de score. */
function finish(mid: number, half: number, from: number, floor: number, to: number): string {
  const end = to - 20, len = end - floor;
  return [-1, 1]
    .map((side) => {
      const edge = mid + side * half;
      return `M${edge} ${from}V${floor}C${edge} ${floor + len * 0.59} ${mid + side * (half - 10)} ${floor + len * 0.75} ${mid + side * 22} ${end}`;
    })
    .join("");
}

const MovingPath = Animated.createAnimatedComponent(Path);

/** Een stuk draad dat zich strak trekt of laat vieren als de score verandert, links en rechts tegelijk. */
function Span({ mid, half, a, b, score }: { mid: number; half: number; a: number; b: number; score: number }) {
  const slack = useSharedValue(slackOf(score));
  useEffect(() => {
    slack.set(withSpring(slackOf(score), { damping: 6, stiffness: 120, mass: 0.7 }));
  }, [score, slack]);
  const moving = useAnimatedProps(() => ({ d: span(mid, half, a, b, slack.value) }));
  return <MovingPath d={span(mid, half, a, b, slackOf(score))} animatedProps={moving} fill="none" stroke={colors.thread} strokeWidth={2.5} strokeLinecap="round" />;
}

/** De twee stippen bij een stuk; ze worden groter als het vastzit. */
function Dots({ mid, half, y, pinned }: { mid: number; half: number; y: number; pinned: boolean }) {
  const size = useSharedValue(pinned ? 1 : 0);
  useEffect(() => {
    size.set(withSpring(pinned ? 1 : 0, { damping: 9, stiffness: 240, mass: 0.6 }));
  }, [pinned, size]);
  const outer = useAnimatedStyle(() => ({ transform: [{ scale: 0.5 + 0.5 * size.value }] }));
  const core = useAnimatedStyle(() => ({ transform: [{ scale: size.value }] }));
  return [-1, 1].map((side) => (
    <Animated.View key={side} style={[styles.dot, { left: mid + side * half - 11, top: y - 11 }, outer]}>
      <Animated.View style={[styles.core, core]} />
    </Animated.View>
  ));
}

/** De draad in het klein, voor op Start: van de roede langs je outfit, en dan naar de score. */
export function ShortThread({ mid, half, floor, to, width, score }: { mid: number; half: number; floor: number; to: number; width: number; score: number }) {
  return (
    <>
      <Svg width={width} height={to} style={styles.over} pointerEvents="none" accessible={false}>
        <Span mid={mid} half={half} a={0} b={floor} score={score} />
        <Path d={finish(mid, half, floor, floor, to)} fill="none" stroke={colors.thread} strokeWidth={2.5} strokeLinecap="round" />
      </Svg>
      <Dots mid={mid} half={half} y={0} pinned={false} />
    </>
  );
}

interface Props {
  /** Het midden, en hoe ver de draden daar links en rechts vandaan lopen. */
  mid: number;
  half: number;
  knots: Knot[];
  /** Per stuk draad hoe goed die twee passen. */
  scores: number[];
  /** De onderkant van het rek, en het midden van de score daaronder. */
  floor: number;
  to: number;
  width: number;
}

/** De rode draad: twee lijnen langs je outfit, elkaars spiegelbeeld, die samenkomen in de score. Strak waar twee stukken passen, bol waar het los zit. Tikken gaat erdoorheen. */
export function Thread({ mid, half, knots, scores, floor, to, width }: Props) {
  const last = knots[knots.length - 1];
  if (!last) return null;
  return (
    <>
      <Svg width={width} height={to} style={styles.over} pointerEvents="none" accessible={false}>
        {knots.slice(1).map((k, i) => (
          <Span key={i} mid={mid} half={half} a={knots[i].y} b={k.y} score={scores[i] ?? 50} />
        ))}
        <Path d={finish(mid, half, last.y, floor, to)} fill="none" stroke={colors.thread} strokeWidth={2.5} strokeLinecap="round" />
      </Svg>
      {knots.map((k) => (
        <Dots key={k.key} mid={mid} half={half} y={k.y} pinned={Boolean(k.pinned)} />
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  over: { position: "absolute", left: 0, top: 0 },
  dot: { position: "absolute", width: 22, height: 22, borderRadius: 11, borderWidth: 3, borderColor: colors.bg, backgroundColor: colors.thread, alignItems: "center", justifyContent: "center", pointerEvents: "none" },
  core: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.bg },
});
