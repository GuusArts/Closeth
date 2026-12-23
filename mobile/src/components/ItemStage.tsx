import { useEffect, useState } from "react";
import { Animated, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { colors, fonts, radius, space, type } from "@/lib/theme";
import type { ClothingItem } from "@/lib/types";
import { Cutout } from "./Cutout";
import { ItemImage } from "./ItemImage";
import { Stage3D } from "./Stage3D";
import { usePieces } from "./stage3d";

type Look = "3d" | "flat" | "photo";
const LOOKS: { look: Look; label: string }[] = [
  { look: "3d", label: "3D" },
  { look: "flat", label: "Plat" },
  { look: "photo", label: "Foto" },
];

/** Eén kledingstuk groot in beeld. Je ziet meteen de uitsnede; zodra het 3D-stuk genaaid is, neemt dat het over. */
export function ItemStage({ item, width }: { item: ClothingItem; width: number }) {
  const height = (width * 5) / 4;
  const [look, setLook] = useState<Look>("3d");
  const [state, setState] = useState<"sewing" | "ready" | "failed">("sewing");
  const [fade] = useState(() => new Animated.Value(0));
  const pieces = usePieces([item]);
  const show3d = look === "3d" && state === "ready";
  useEffect(() => {
    Animated.timing(fade, { toValue: show3d ? 1 : 0, duration: 320, useNativeDriver: Platform.OS !== "web" }).start();
  }, [fade, show3d]);

  if (!item.cutout_path) {
    return <ItemImage path={item.image_path} color={item.primary_color} style={[styles.photo, { width, height }]} accessibilityLabel={item.name ?? "Kledingstuk"} />;
  }
  const name = item.name ?? "Kledingstuk";
  return (
    <View style={[styles.stage, { width, height }]}>
      {look === "photo" ? (
        <ItemImage path={item.image_path} color={item.primary_color} style={{ width, height }} accessibilityLabel={name} />
      ) : (
        <>
          <Animated.View style={[styles.flat, { opacity: fade.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }]} accessible accessibilityRole="image" accessibilityLabel={name}>
            <Cutout item={item} width={width * 0.68} height={height * 0.68} />
          </Animated.View>
          {state !== "failed" && (
            <Animated.View style={[styles.solid, { opacity: fade }]} pointerEvents={show3d ? "auto" : "none"} accessible accessibilityRole="image" accessibilityLabel={`${name} in 3D, veeg opzij om te draaien`}>
              <Stage3D
                pieces={pieces}
                inline
                style={StyleSheet.absoluteFill}
                onMessage={(m) => {
                  if (m.type === "fail") setState("failed");
                  if (m.type === "done" && m.pieces.length) setState("ready");
                }}
              />
            </Animated.View>
          )}
        </>
      )}
      <View style={styles.switch} accessibilityRole="tablist">
        {LOOKS.filter((l) => l.look !== "3d" || state !== "failed").map((l) => {
          const on = l.look === look || (l.look === "flat" && look === "3d" && state === "failed");
          return (
            <Pressable key={l.look} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => setLook(l.look)} style={[styles.tab, on && styles.tabOn]}>
              <Text style={[styles.tabText, on && { color: colors.onInk }]}>{l.label}</Text>
            </Pressable>
          );
        })}
      </View>
      {look === "3d" && state === "sewing" && <Text style={styles.busy}>wordt genaaid…</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  photo: { borderRadius: radius.hero, marginTop: space.sm },
  stage: { marginTop: space.sm, borderRadius: radius.hero, overflow: "hidden", backgroundColor: colors.pink },
  flat: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center", paddingBottom: 62 },
  solid: { ...StyleSheet.absoluteFill, bottom: 58 },
  switch: { position: "absolute", left: space.md, bottom: space.md, flexDirection: "row", padding: 4, borderRadius: 24, backgroundColor: colors.bg },
  tab: { height: 40, minWidth: 56, paddingHorizontal: space.md, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  tabOn: { backgroundColor: colors.primary },
  tabText: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.ink },
  busy: { ...type.small, position: "absolute", right: space.lg, bottom: space.xl, color: colors.ink },
});
