import { useEffect } from "react";
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from "react-native-reanimated";
import Svg, { Circle, Path } from "react-native-svg";
import { colors } from "@/lib/theme";

/** Veiligheidsspeld: open is los, dicht is vastgespeld. Klikt met een veertje dicht. */
export function SafetyPin({ closed, size = 30 }: { closed: boolean; size?: number }) {
  const color = closed ? colors.loose : colors.onPrimaryMuted;
  const pop = useSharedValue(1);
  useEffect(() => {
    if (closed) pop.set(withSequence(withTiming(1.35, { duration: 90 }), withSpring(1, { damping: 6, stiffness: 220 })));
  }, [closed, pop]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: "-18deg" }, { scale: pop.value }] }));
  return (
    <Animated.View style={style}>
      <Svg width={size} height={size} viewBox="0 0 30 30" accessible={false}>
        <Path d="M13 20.5 11 8.5" stroke={color} strokeWidth={2.2} strokeLinecap="round" />
        <Path d={closed ? "M17 20.5 19 8.5" : "M17 20.5 27 11.5"} stroke={color} strokeWidth={2.2} strokeLinecap="round" />
        <Circle cx={15} cy={23} r={3.6} fill="none" stroke={color} strokeWidth={2.2} />
        <Path d="M8 9.5V8a7 5.5 0 0 1 14 0v1.5a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1Z" fill={color} />
      </Svg>
    </Animated.View>
  );
}
