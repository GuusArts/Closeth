import { BlurView } from "expo-blur";
import type { ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

interface Props {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Blursterkte; 40 voor de tabbalk, 30 voor elementen op foto's. */
  intensity?: number;
  /** Witte laag over de blur. Blijft ook zichtbaar waar blur niet werkt (web, oud Android). */
  tintOpacity?: number;
  borderOpacity?: number;
  radius?: number;
}

/**
 * Matglas-oppervlak: blur + doorschijnende witte laag + lichte rand.
 * Zonder werkende blur blijft de doorschijnende laag, dus het ziet er nog steeds goed uit.
 */
export function Glass({ children, style, intensity = 30, tintOpacity = 0.5, borderOpacity = 0.6, radius = 999 }: Props) {
  return (
    <View style={[{ borderRadius: radius, overflow: "hidden" }, style]}>
      <BlurView tint="light" intensity={intensity} style={StyleSheet.absoluteFill} />
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            borderRadius: radius,
            backgroundColor: `rgba(255,255,255,${tintOpacity})`,
            borderWidth: 1,
            borderColor: `rgba(255,255,255,${borderOpacity})`,
          },
        ]}
      />
      {children}
    </View>
  );
}
