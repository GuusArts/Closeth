import { useEffect } from "react";
import Animated, { useAnimatedProps, useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { StyleSheet } from "react-native";
import Svg, { Path } from "react-native-svg";
import { colors } from "@/lib/theme";

/** Een plek waar de draad een stuk vasthoudt. */
export interface Knot {
  key: string;
  y: number;
  pinned?: boolean;
}

/** Vanaf deze score hangt de draad kaarsrecht. */
const TAUT = 78;
const slackOf = (score: number) => Math.max(0, TAUT - score) * 0.5;

function curve(x: number, ay: number, by: number, slack: number): string {
  "worklet";
  const len = by - ay;
  return `M${x} ${ay}C${x + slack} ${ay + len * 0.3} ${x - slack} ${ay + len * 0.7} ${x} ${by}`;
}

const MovingPath = Animated.createAnimatedComponent(Path);

/** Een stuk draad dat zich strak trekt of laat vieren als de score verandert. */
function Segment({ x, a, b, score }: { x: number; a: number; b: number; score: number }) {
  const slack = useSharedValue(slackOf(score));
  useEffect(() => {
    slack.set(withSpring(slackOf(score), { damping: 6, stiffness: 120, mass: 0.7 }));
  }, [score, slack]);
  const moving = useAnimatedProps(() => ({ d: curve(x, a, b, slack.value) }));
  return <MovingPath d={curve(x, a, b, slackOf(score))} animatedProps={moving} fill="none" stroke={colors.thread} strokeWidth={2.5} strokeLinecap="round" />;
}

/** De stip op de draad; wordt groter als het stuk vastzit. */
function Dot({ x, y, pinned }: { x: number; y: number; pinned: boolean }) {
  const size = useSharedValue(pinned ? 1 : 0);
  useEffect(() => {
    size.set(withSpring(pinned ? 1 : 0, { damping: 9, stiffness: 240, mass: 0.6 }));
  }, [pinned, size]);
  const outer = useAnimatedStyle(() => ({ transform: [{ scale: 0.5 + 0.5 * size.value }] }));
  const core = useAnimatedStyle(() => ({ transform: [{ scale: size.value }] }));
  return (
    <Animated.View style={[styles.dot, { left: x - 11, top: y - 11 }, outer]}>
      <Animated.View style={[styles.core, core]} />
    </Animated.View>
  );
}

interface Props {
  /** De draad loopt recht naar beneden op deze plek. */
  x: number;
  knots: Knot[];
  /** Per stuk draad hoe goed die twee passen. */
  scores: number[];
  /** Tot hier loopt hij door, naar de score. */
  end?: number;
  width: number;
  height: number;
}

/** De rode draad langs je outfit: strak waar twee stukken bij elkaar passen, slap waar het los zit. Raakt niets aan, tikken gaat erdoorheen. */
export function Thread({ x, knots, scores, end, width, height }: Props) {
  const last = knots[knots.length - 1];
  if (!last) return null;
  return (
    <>
      <Svg width={width} height={height} style={styles.over} pointerEvents="none" accessible={false}>
        {knots.slice(1).map((k, i) => (
          <Segment key={i} x={x} a={knots[i].y} b={k.y} score={scores[i] ?? 50} />
        ))}
        {end !== undefined && <Path d={`M${x} ${last.y}V${end}`} stroke={colors.thread} strokeWidth={2.5} />}
      </Svg>
      {knots.map((k) => (
        <Dot key={k.key} x={x} y={k.y} pinned={Boolean(k.pinned)} />
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  over: { position: "absolute", left: 0, top: 0 },
  dot: { position: "absolute", width: 22, height: 22, borderRadius: 11, borderWidth: 3, borderColor: colors.bg, backgroundColor: colors.thread, alignItems: "center", justifyContent: "center", pointerEvents: "none" },
  core: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.bg },
});
