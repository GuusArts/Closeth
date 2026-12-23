import Svg, { Path } from "react-native-svg";
import { colors } from "@/lib/theme";

export type HangerKind = "shoulders" | "clips" | "hook";

const DRAWN: Record<HangerKind, string> = {
  shoulders: "M65 24V15a7 7 0 1 1 7-7M65 24L8 52H122Z",
  clips: "M65 34V15a7 7 0 1 1 7-7M22 34H108M34 28V48M96 28V48",
  hook: "M72 8a7 7 0 1 0-7 7V34a9 9 0 0 1-18 0",
};

/** Kleerhanger. "clips" is voor broeken en rokken, "hook" voor een muts, sjaal of tas. */
export function Hanger({ width = 130, kind = "shoulders", color = colors.wood }: { width?: number; kind?: HangerKind; color?: string }) {
  const height = (width * 58) / 130;
  return (
    <Svg width={width} height={height} viewBox="0 0 130 58" accessible={false}>
      <Path d={DRAWN[kind]} fill="none" stroke={color} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
