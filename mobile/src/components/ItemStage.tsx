import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors, fonts, radius, space } from "@/lib/theme";
import type { ClothingItem } from "@/lib/types";
import { Cutout } from "./Cutout";
import { Hanger, type HangerKind } from "./Hanger";
import { ItemImage } from "./ItemImage";

type Look = "hung" | "photo";
const LOOKS: { look: Look; label: string }[] = [
  { look: "hung", label: "Aan de rail" },
  { look: "photo", label: "Foto" },
];
const KIND: Record<string, HangerKind | undefined> = { top: "shoulders", dress: "shoulders", outerwear: "shoulders", bottom: "clips", accessory: "hook" };
/** Zoveel zakt het stuk onder de rail, per breedte van de hanger. */
const DROP: Record<HangerKind, number> = { shoulders: 0.2, clips: 0.29, hook: 0.31 };

/** Eén kledingstuk groot in beeld, gestreken aan de rail. Of de foto zoals je hem maakte. */
export function ItemStage({ item, width }: { item: ClothingItem; width: number }) {
  const height = (width * 5) / 4;
  const [look, setLook] = useState<Look>("hung");
  const name = item.name ?? "Kledingstuk";
  if (!item.cutout_path) {
    return <ItemImage path={item.image_path} color={item.primary_color} style={[styles.photo, { width, height }]} accessibilityLabel={name} />;
  }
  const kind = KIND[item.category ?? ""], hanger = width * (kind === "hook" ? 0.36 : 0.46), rod = 26;
  const drop = kind ? rod + hanger * DROP[kind] : 40;
  return (
    <View style={[styles.stage, { width, height }]}>
      {look === "photo" ? (
        <ItemImage path={item.image_path} color={item.primary_color} style={{ width, height }} accessibilityLabel={name} />
      ) : (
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
          <Pressable key={l.look} accessibilityRole="tab" accessibilityState={{ selected: l.look === look }} onPress={() => setLook(l.look)} style={[styles.tab, l.look === look && styles.tabOn]}>
            <Text style={[styles.tabText, l.look === look && { color: colors.onInk }]}>{l.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  photo: { borderRadius: radius.card, marginTop: space.sm },
  stage: { marginTop: space.sm, borderRadius: radius.card, overflow: "hidden", backgroundColor: colors.surface },
  rod: { position: "absolute", left: 0, right: 0, height: 1, backgroundColor: colors.ink },
  switch: { position: "absolute", left: space.md, bottom: space.md, flexDirection: "row", padding: 3, borderRadius: radius.card, backgroundColor: colors.bg },
  tab: { height: 38, minWidth: 56, paddingHorizontal: space.md, borderRadius: radius.card - 3, alignItems: "center", justifyContent: "center" },
  tabOn: { backgroundColor: colors.ink },
  tabText: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.ink },
});
