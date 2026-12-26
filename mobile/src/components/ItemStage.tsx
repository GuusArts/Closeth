import { useEffect, useState } from "react";
import { ActivityIndicator, Animated, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { click } from "@/lib/feel";
import { plainName } from "@/lib/names";
import { colors, fonts, radius, space, type } from "@/lib/theme";
import type { ClothingItem } from "@/lib/types";
import { Cutout } from "./Cutout";
import { Hanger, type HangerKind } from "./Hanger";
import { IconButton } from "./IconButton";
import { ItemImage } from "./ItemImage";
import { Stage3D } from "./Stage3D";
import { usePieces } from "./stage3d";

type Look = "hung" | "3d" | "photo";
const LOOKS: { look: Look; label: string }[] = [
  { look: "hung", label: "Aan de rail" },
  { look: "3d", label: "3D" },
  { look: "photo", label: "Foto" },
];
const KIND: Record<string, HangerKind | undefined> = { top: "shoulders", dress: "shoulders", outerwear: "shoulders", bottom: "clips", accessory: "hook" };
/** Zoveel zakt het stuk onder de rail, per breedte van de hanger. */
const DROP: Record<HangerKind, number> = { shoulders: 0.2, clips: 0.29, hook: 0.31 };
/** Zoveel ruimte houden de knoppen onderin. */
const FOOT = 58;

/** Eén kledingstuk groot in beeld: gestreken aan de rail, rondom in 3D, of de foto zoals je hem maakte. */
export function ItemStage({ item, width, onTurn, turning }: { item: ClothingItem; width: number; onTurn?: () => void; turning?: boolean }) {
  const height = (width * 5) / 4;
  const [look, setLook] = useState<Look>("hung");
  const name = plainName(item);
  if (!item.cutout_path) {
    return <ItemImage path={item.image_path} color={item.primary_color} style={[styles.photo, { width, height }]} accessibilityLabel={name} />;
  }
  const turn = item.photos?.find((p) => p.path === item.image_path)?.turn ?? 0;
  const kind = KIND[item.category ?? ""], hanger = width * (kind === "hook" ? 0.36 : 0.46), rod = 26;
  const drop = kind ? rod + hanger * DROP[kind] : 40;
  return (
    <View style={[styles.stage, { width, height }]}>
      {look === "photo" && <ItemImage path={item.image_path} color={item.primary_color} style={{ width, height }} turn={{ by: turn, width, height }} accessibilityLabel={name} />}
      {look === "3d" && <Around item={item} width={width} height={height} name={name} />}
      {look === "hung" && (
        <View style={{ alignItems: "center" }} accessible accessibilityRole="image" accessibilityLabel={name}>
          {kind && (
            <>
              <View style={[styles.rod, { top: rod }]} />
              <View style={{ position: "absolute", top: rod }}>
                <Hanger kind={kind} width={hanger} />
              </View>
            </>
          )}
          <Cutout item={item} width={width * 0.8} height={height - drop - 76} align={kind ? "top" : "center"} style={{ marginTop: drop }} />
        </View>
      )}
      <View style={styles.switch} accessibilityRole="tablist">
        {LOOKS.map((l) => (
          <Pressable
            key={l.look}
            accessibilityRole="tab"
            accessibilityState={{ selected: l.look === look }}
            onPress={() => {
              click();
              setLook(l.look);
            }}
            style={[styles.tab, l.look === look && styles.tabOn]}
          >
            <Text style={[styles.tabText, l.look === look && { color: colors.onInk }]}>{l.label}</Text>
          </Pressable>
        ))}
      </View>
      {onTurn && look !== "3d" && (
        <View style={styles.turn}>
          {turning ? (
            <View style={styles.turning}>
              <ActivityIndicator color={colors.ink} />
            </View>
          ) : (
            <IconButton icon="turn" variant="white" accessibilityLabel="Kwartslag draaien" onPress={onTurn} />
          )}
        </View>
      )}
    </View>
  );
}

/** Het stuk in 3D. Zolang het genaaid wordt zie je de uitsnede; daarna neemt het 3D-stuk het over. */
function Around({ item, width, height, name }: { item: ClothingItem; width: number; height: number; name: string }) {
  const [state, setState] = useState<"sewing" | "ready" | "failed">("sewing");
  const [fade] = useState(() => new Animated.Value(0));
  const pieces = usePieces([item]);
  useEffect(() => {
    Animated.timing(fade, { toValue: state === "ready" ? 1 : 0, duration: 320, useNativeDriver: Platform.OS !== "web" }).start();
  }, [fade, state]);
  return (
    <>
      <Animated.View style={[styles.flat, { opacity: fade.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }]}>
        <Cutout item={item} width={width * 0.68} height={height * 0.68} />
      </Animated.View>
      {state !== "failed" && (
        <Animated.View style={[styles.solid, { opacity: fade }]} accessible accessibilityRole="image" accessibilityLabel={`${name} in 3D, veeg opzij om te draaien`}>
          <Stage3D
            pieces={pieces}
            inline
            style={StyleSheet.absoluteFill}
            onMessage={(m) => {
              if (m.type === "fail") setState("failed");
              if (m.type === "lost") setState("sewing");
              if (m.type === "done" && m.pieces.length) setState("ready");
            }}
          />
        </Animated.View>
      )}
      <Text style={styles.note}>{state === "sewing" ? "wordt genaaid…" : state === "failed" ? "3D lukt hier niet" : "veeg opzij"}</Text>
    </>
  );
}

const styles = StyleSheet.create({
  photo: { borderRadius: radius.card, marginTop: space.sm },
  stage: { marginTop: space.sm, borderRadius: radius.card, overflow: "hidden", backgroundColor: colors.surface },
  rod: { position: "absolute", left: 0, right: 0, height: 1, backgroundColor: colors.ink },
  flat: { ...StyleSheet.absoluteFill, bottom: FOOT, alignItems: "center", justifyContent: "center" },
  solid: { ...StyleSheet.absoluteFill, bottom: FOOT },
  note: { ...type.small, position: "absolute", right: space.lg, bottom: space.md + 13, pointerEvents: "none" },
  switch: { position: "absolute", left: space.md, bottom: space.md, flexDirection: "row", padding: 3, borderRadius: radius.card, backgroundColor: colors.bg },
  turn: { position: "absolute", right: space.md, bottom: space.md },
  turning: { width: 44, height: 44, borderRadius: radius.card, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center" },
  tab: { height: 38, minWidth: 56, paddingHorizontal: space.md, borderRadius: radius.card - 3, alignItems: "center", justifyContent: "center" },
  tabOn: { backgroundColor: colors.ink },
  tabText: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.ink },
});
