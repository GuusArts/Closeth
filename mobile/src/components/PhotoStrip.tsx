import { Pressable, ScrollView, StyleSheet, Text } from "react-native";
import { MAX_PHOTOS } from "@/lib/api";
import { colors, radius, space, type } from "@/lib/theme";
import type { ClothingItem, ItemPhoto } from "@/lib/types";
import { Cutout } from "./Cutout";
import { Icon, type IconName } from "./Icon";

/** Foto's van een stuk als ze los staan: oudere stukken hebben alleen image_path. */
export function photosOf(item: ClothingItem): ItemPhoto[] {
  if (item.photos?.length) return item.photos;
  return item.image_path ? [{ path: item.image_path, cutout_path: item.cutout_path, cutout_ratio: item.cutout_ratio }] : [];
}

interface Props {
  item: ClothingItem;
  onChoose: (photo: ItemPhoto) => void;
  onAdd: () => void;
  /** Zoek op internet een nettere foto van hetzelfde stuk. */
  onSearch: () => void;
  disabled?: boolean;
}

/** Rijtje foto's van een kledingstuk: tik om een andere definitief te maken, of voeg er een toe. */
export function PhotoStrip({ item, onChoose, onAdd, onSearch, disabled }: Props) {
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
            style={[styles.tile, { backgroundColor: colors.surface, borderColor: on ? colors.ink : "transparent" }]}
          >
            <Cutout item={{ ...item, image_path: p.path, cutout_path: p.cutout_path }} width={58} height={58} />
          </Pressable>
        );
      })}
      {photos.length < MAX_PHOTOS && (
        <Add icon="camera" label="Foto" hint="Foto toevoegen" disabled={disabled} onPress={onAdd} />
      )}
      {photos.length > 0 && <Add icon="search" label="Zoek" hint="Betere foto zoeken" disabled={disabled} onPress={onSearch} />}
    </ScrollView>
  );
}

function Add({ icon, label, hint, disabled, onPress }: { icon: IconName; label: string; hint: string; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={hint} disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.tile, styles.add, pressed && { opacity: 0.7 }]}>
      <Icon name={icon} size={22} color={colors.ink} weight="regular" />
      <Text style={[type.tag, { color: colors.ink }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { gap: space.sm },
  tile: { width: 72, height: 72, borderRadius: radius.card, borderWidth: 2, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  add: { backgroundColor: colors.surface, borderColor: "transparent", gap: 3 },
});
