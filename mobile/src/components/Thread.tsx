import { useEffect } from "react";
import Animated, { useAnimatedProps, useSharedValue, withSpring } from "react-native-reanimated";
import Svg, { Circle, G, Path } from "react-native-svg";
import { colors } from "@/lib/theme";

export interface Point {
  x: number;
  y: number;
}

const slackOf = (score: number, side: number) => Math.max(0, 85 - score) * 0.9 * side;

function curve(ax: number, ay: number, bx: number, by: number, slack: number): string {
  "worklet";
  const len = Math.hypot(bx - ax, by - ay) || 1;
  const nx = -(by - ay) / len, ny = (bx - ax) / len;
  const px = (t: number, s: number) => ax + (bx - ax) * t + nx * slack * s, py = (t: number, s: number) => ay + (by - ay) * t + ny * slack * s;
  return `M${ax} ${ay} C${px(0.3, 1)} ${py(0.3, 1)} ${px(0.7, -1)} ${py(0.7, -1)} ${bx} ${by}`;
}

/** Gestikte draad tussen twee punten: recht en strak bij een hoge score, slap bij een lage. */
export function stitch(a: Point, b: Point, score: number, side = 1): string {
  return curve(a.x, a.y, b.x, b.y, slackOf(score, side));
}

const MovingPath = Animated.createAnimatedComponent(Path);

/** Een stuk draad dat zich strak trekt of laat vieren als de score verandert. */
function Segment({ a, b, score, side, color }: { a: Point; b: Point; score: number; side: number; color: string }) {
  const { x: ax, y: ay } = a, { x: bx, y: by } = b;
  const slack = useSharedValue(slackOf(score, side));
  useEffect(() => {
    slack.value = withSpring(slackOf(score, side), { damping: 6, stiffness: 110, mass: 0.7 });
  }, [score, side, slack]);
  const moving = useAnimatedProps(() => ({ d: curve(ax, ay, bx, by, slack.value) }));
  const still = curve(ax, ay, bx, by, slackOf(score, side));
  return (
    <G>
      {/* Lichte rand, zodat de draad ook op rode of bruine kleding te zien is. */}
      <MovingPath d={still} animatedProps={moving} fill="none" stroke={colors.bg} strokeWidth={7} strokeDasharray="9 7" strokeLinecap="round" opacity={0.75} />
      <MovingPath d={still} animatedProps={moving} fill="none" stroke={color} strokeWidth={3.5} strokeDasharray="9 7" strokeLinecap="round" />
    </G>
  );
}

/** Tekent de draad langs een rij punten; raakt niets aan, dus tikken gaat er doorheen. */
export function Thread({ points, scores, width, height, color = colors.accent }: { points: Point[]; /** Per stuk draad hoe goed die twee passen. */ scores: number[]; width: number; height: number; color?: string }) {
  if (points.length < 2) return null;
  return (
    <Svg width={width} height={height} style={{ position: "absolute", left: 0, top: 0 }} pointerEvents="none" accessible={false}>
      {points.slice(1).map((p, i) => (
        <Segment key={i} a={points[i]} b={p} score={scores[i] ?? 50} side={i % 2 ? -1 : 1} color={color} />
      ))}
      {points.map((p, i) => (
        <Circle key={i} cx={p.x} cy={p.y} r={5} fill={color} stroke={colors.bg} strokeWidth={2} />
      ))}
    </Svg>
  );
}
