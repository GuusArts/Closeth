import { useEffect, useState } from "react";
import { Animated, Platform, StyleSheet, useWindowDimensions, View } from "react-native";
import { colors, PAGE, space } from "@/lib/theme";
import type { ClothingItem } from "@/lib/types";
import { Button } from "./Button";
import { FlatLook } from "./FlatLook";
import { Stage3D } from "./Stage3D";
import { usePieces } from "./stage3d";

/** Strook onder de outfit voor de knop. */
const BAR = 78;
const OVER = /vest|trui|hoodie|sweater/i;

/** De hele outfit in 3D bovenaan de pagina. Plat zolang er genaaid wordt, en plat blijft het als 3D niet lukt. */
export function OutfitStage({ items, top, score, loved, onChange }: { items: ClothingItem[]; top: number; score?: number; loved?: boolean; onChange: () => void }) {
  const { width, height: screen } = useWindowDimensions();
  const height = Math.min(640, screen * 0.68);
  const [state, setState] = useState<"sewing" | "ready" | "failed">("sewing");
  const [fade] = useState(() => new Animated.Value(0));
  const tops = items.filter((i) => i.category === "top");
  const pieces = usePieces(items, tops.length > 1 ? (tops.find((i) => OVER.test(i.subcategory ?? "")) ?? tops[1]).id : undefined);
  useEffect(() => {
    Animated.timing(fade, { toValue: state === "ready" ? 1 : 0, duration: 320, useNativeDriver: Platform.OS !== "web" }).start();
  }, [fade, state]);
  const own = items.some((i) => i.owned !== false && i.cutout_path);
  return (
    <View style={{ height: top + height }}>
      <Animated.View style={[styles.flat, { top, opacity: fade.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }]}>
        <FlatLook items={items} width={width * 0.78} height={(height - BAR) * 0.96} />
      </Animated.View>
      {state !== "failed" && (
        <Animated.View style={[styles.stage, { top, opacity: fade }]} pointerEvents={state === "ready" ? "auto" : "none"} accessible accessibilityRole="image" accessibilityLabel="Je outfit in 3D, veeg opzij om te draaien">
          <Stage3D
            pieces={pieces}
            open
            inline
            mate
            score={score}
            loved={loved}
            style={StyleSheet.absoluteFill}
            onMessage={(m) => {
              if (m.type === "fail") setState("failed");
              if (m.type === "done" && m.pieces.length) setState("ready");
            }}
          />
        </Animated.View>
      )}
      {own && <Button label="Kleed om" icon="outfits" onPress={onChange} style={styles.change} />}
    </View>
  );
}

const styles = StyleSheet.create({
  flat: { position: "absolute", left: 0, right: 0, bottom: BAR, alignItems: "center", justifyContent: "center" },
  stage: { position: "absolute", left: 0, right: 0, bottom: BAR, backgroundColor: colors.pink },
  change: { position: "absolute", left: PAGE, right: PAGE, bottom: space.lg },
});
