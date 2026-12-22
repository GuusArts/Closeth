import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { MAX_PHOTOS } from "@/lib/api";
import { colors, space } from "@/lib/theme";
import type { ClothingItem, ItemPhoto } from "@/lib/types";
import { Cutout } from "./Cutout";
import { Icon } from "./Icon";

/** Foto's van een stuk als ze los staan: oudere stukken hebben alleen image_path. */
export function photosOf(item: ClothingItem): ItemPhoto[] {
  if (item.photos?.length) return item.photos;
  return item.image_path ? [{ path: item.image_path, cutout_path: item.cutout_path, cutout_ratio: item.cutout_ratio }] : [];
}

interface Props {
  item: ClothingItem;
  onChoose: (photo: ItemPhoto) => void;
  onAdd: () => void;
  /** Op een donkere achtergrond. */
  dark?: boolean;
  disabled?: boolean;
}

/** Rijtje foto's van een kledingstuk: tik om een andere definitief te maken, of voeg er een toe. */
export function PhotoStrip({ item, onChoose, onAdd, dark, disabled }: Props) {
  const photos = photosOf(item);
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} style={{ flexGrow: 0 }}>
      {photos.map((p, i) => {
        const on = p.path === item.image_path;
        return (
          <Pressable
            key={p.path}
            accessibilityRole="radio"
            accessibilityState={{ checked: on, disabled }}
            accessibilityLabel={`Foto ${i + 1}${on ? ", gekozen" : ""}`}
            disabled={disabled}
            onPress={() => onChoose(p)}
            style={[styles.tile, { backgroundColor: dark ? "rgba(255,255,255,0.12)" : colors.primarySoft, borderColor: on ? colors.accent : "transparent" }]}
          >
            <Cutout item={{ ...item, image_path: p.path, cutout_path: p.cutout_path }} width={58} height={58} />
          </Pressable>
        );
      })}
      {photos.length < MAX_PHOTOS && (
        <Pressable accessibilityRole="button" accessibilityLabel="Foto toevoegen" disabled={disabled} onPress={onAdd} style={[styles.tile, styles.add, { borderColor: dark ? colors.pink : colors.muted }]}>
          <View>
            <Icon name="camera" size={24} color={dark ? colors.onInk : colors.ink} weight="regular" />
          </View>
        </Pressable>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: space.sm },
  tile: { width: 72, height: 72, borderRadius: 14, borderWidth: 2.5, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  add: { borderStyle: "dashed", borderWidth: 2 },
});
