import Svg, { Path } from "react-native-svg";
import { colors } from "@/lib/theme";

export type HangerKind = "shoulders" | "clips" | "hook";

const DRAWN: Record<HangerKind, string> = {
  shoulders: "M65 26V15a7 7 0 1 1 7-7M65 26L10 50H120Z",
  clips: "M65 32V15a7 7 0 1 1 7-7M22 32H108M34 27V42M96 27V42",
  hook: "M72 8a7 7 0 1 0-7 7V30",
};

/** Kleerhanger van dun staal. "clips" is voor broeken en rokken, "hook" voor een muts, sjaal of tas. */
export function Hanger({ width = 130, kind = "shoulders", color = colors.ink }: { width?: number; kind?: HangerKind; color?: string }) {
  return (
    <Svg width={width} height={(width * 58) / 130} viewBox="0 0 130 58" accessible={false}>
      {/* De lijn blijft even dun, hoe groot de hanger ook is. */}
      <Path d={DRAWN[kind]} fill="none" stroke={color} strokeWidth={Math.min(5, (1.6 * 130) / width)} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
