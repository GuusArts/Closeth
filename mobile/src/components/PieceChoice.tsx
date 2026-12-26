import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Alert } from "@/lib/alert";
import { errorMessage, takePiece } from "@/lib/api";
import { wardrobeChanged } from "@/lib/changes";
import { click, done } from "@/lib/feel";
import { space, type } from "@/lib/theme";
import type { ClothingItem, Piece } from "@/lib/types";
import { Chip } from "./Chip";
import { ChipRow } from "./ChipRow";

export const PIECE_LABELS: Record<Piece, string> = { boven: "Bovenstuk", jas: "Jas", jurk: "Jurk", onder: "Broek", schoen: "Schoenen", sok: "Sokken", tas: "Tas", hoofd: "Muts of pet", overig: "Accessoire" };

/**
 * Staat er meer op de foto dan een stuk, dan kies je hier welk stuk je bedoelde. Anders staat er niets, en heb je al
 * gekozen ook niet; again laat de keuze dan toch zien.
 */
export function PieceChoice({ item, disabled, again, onBusy, onTaken }: { item: ClothingItem; disabled?: boolean; again?: boolean; onBusy: (busy: boolean) => void; onTaken: () => void }) {
  const photo = item.photos?.find((p) => p.path === item.image_path);
  const [asked, setAsked] = useState<Piece>();
  // Een winkel zegt zelf al welk stuk het is.
  if (!photo?.pieces || photo.pieces.length < 2 || item.shop_title || (photo.picked && !again)) return null;
  async function take(piece: Piece) {
    if (disabled || asked || piece === photo?.piece) return;
    click();
    setAsked(piece);
    onBusy(true);
    try {
      await takePiece(item.id, piece);
      done();
      wardrobeChanged();
      onTaken();
    } catch (err) {
      Alert.alert("Dat lukte niet", errorMessage(err));
    }
    setAsked(undefined);
    onBusy(false);
  }
  return (
    <View style={styles.box}>
      <Text style={type.small}>{again ? "Een ander stuk van je foto" : "Er staat meer op je foto. Welk stuk bedoel je?"}</Text>
      <ChipRow>
        {photo.pieces.map((p) => (
          <Chip key={p} label={PIECE_LABELS[p]} selected={(asked ?? photo.piece) === p} onPress={() => take(p)} />
        ))}
      </ChipRow>
    </View>
  );
}

const styles = StyleSheet.create({ box: { gap: space.sm } });
