import { StyleSheet, Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { type Frame, type Spot, stitchPoint, tension } from "@/lib/rack";
import { colors, fonts } from "@/lib/theme";
import type { ClothingItem } from "@/lib/types";
import { ROW_START } from "./ButtonRow";
import { Thread } from "./Thread";

interface Props {
  frames: Record<Spot, Frame>;
  /** De stukken die hangen, in de volgorde van de draad. */
  pieces: { spot: Spot; item: ClothingItem }[];
  width: number;
  height: number;
  pairs?: { a_id: string; b_id: string; score: number }[];
  /** Loopt de draad door naar de knopenrij? */
  onward?: boolean;
}

/** De rode draad door het rek: strak waar twee stukken bij elkaar passen, slap waar het los zit. */
export function RackThread({ frames, pieces, width, height, pairs, onward }: Props) {
  const points = pieces.map(({ spot }) => stitchPoint(spot, frames[spot]));
  const scores = pieces.slice(1).map(({ item }, i) => tension(pairs, pieces[i].item.id, item.id));
  const worst = scores.indexOf(Math.min(...scores));
  const last = points[points.length - 1];
  const end = { x: ROW_START.x, y: height + ROW_START.y };
  const tail = last && `M${last.x} ${last.y}C${last.x - 6} ${last.y + 34} ${end.x} ${end.y - 44} ${end.x} ${end.y - 30}`;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {onward && tail && (
        <Svg width={width} height={end.y} style={{ position: "absolute", left: 0, top: 0 }} accessible={false}>
          <Path d={tail} fill="none" stroke={colors.bg} strokeWidth={7} strokeDasharray="9 7" strokeLinecap="round" opacity={0.75} />
          <Path d={tail} fill="none" stroke={colors.accent} strokeWidth={3.5} strokeDasharray="9 7" strokeLinecap="round" />
        </Svg>
      )}
      <Thread points={points} scores={scores} width={width} height={height} />
      {scores[worst] < 35 && (
        <View style={[styles.knot, { left: (points[worst].x + points[worst + 1].x) / 2 - 32, top: (points[worst].y + points[worst + 1].y) / 2 - 13 }]}>
          <Text style={styles.knotText}>zit los</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  knot: { position: "absolute", width: 64, height: 26, borderRadius: 8, backgroundColor: colors.loose, alignItems: "center", justifyContent: "center" },
  knotText: { fontFamily: fonts.monoMedium, fontSize: 13, color: colors.ink },
});
