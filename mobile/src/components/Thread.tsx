import Svg, { Circle, G, Path } from "react-native-svg";
import { colors } from "@/lib/theme";

export interface Point {
  x: number;
  y: number;
}

/** Gestikte draad tussen twee punten: recht en strak bij een hoge score, slap bij een lage. */
export function stitch(a: Point, b: Point, score: number, side = 1): string {
  const slack = Math.max(0, 85 - score) * 0.9 * side;
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len;
  const at = (t: number, s: number) => `${a.x + (b.x - a.x) * t + nx * slack * s} ${a.y + (b.y - a.y) * t + ny * slack * s}`;
  return `M${a.x} ${a.y} C${at(0.3, 1)} ${at(0.7, -1)} ${b.x} ${b.y}`;
}

/** Tekent de draad langs een rij punten; raakt niets aan, dus tikken gaat er doorheen. */
export function Thread({ points, scores, width, height, color = colors.accent }: { points: Point[]; /** Per stuk draad hoe goed die twee passen. */ scores: number[]; width: number; height: number; color?: string }) {
  if (points.length < 2) return null;
  return (
    <Svg width={width} height={height} style={{ position: "absolute", left: 0, top: 0 }} pointerEvents="none" accessible={false}>
      {points.slice(1).map((p, i) => {
        const d = stitch(points[i], p, scores[i] ?? 50, i % 2 ? -1 : 1);
        return (
          <G key={i}>
            {/* Lichte rand, zodat de draad ook op rode of bruine kleding te zien is. */}
            <Path d={d} fill="none" stroke={colors.bg} strokeWidth={7} strokeDasharray="9 7" strokeLinecap="round" opacity={0.75} />
            <Path d={d} fill="none" stroke={color} strokeWidth={3.5} strokeDasharray="9 7" strokeLinecap="round" />
          </G>
        );
      })}
      {points.map((p, i) => (
        <Circle key={i} cx={p.x} cy={p.y} r={5} fill={color} stroke={colors.bg} strokeWidth={2} />
      ))}
    </Svg>
  );
}
