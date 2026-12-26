import { useState } from "react";
import { Pressable, ScrollView, type StyleProp, Text, useWindowDimensions, type ViewStyle } from "react-native";
import { useTaste } from "@/lib/data";
import { click } from "@/lib/feel";
import { space, type } from "@/lib/theme";
import type { ClothingItem } from "@/lib/types";
import { FitCard } from "./FitCard";
import { fitWord, ScoreDot } from "./ScoreDot";
import { Sheet } from "./Sheet";
import { VerdictRow } from "./VerdictRow";

/** De score van je outfit. Tik erop voor het waarom, en om te zeggen wat jij ervan vindt; op het scherm zelf blijft het rustig. */
export function ScoreButton({ items, score, outfitId, style }: { items: ClothingItem[]; score?: number; outfitId?: string; style?: StyleProp<ViewStyle> }) {
  const [open, setOpen] = useState(false);
  const ready = score !== undefined && items.length >= 2;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={ready ? `Score ${score}, ${fitWord(score).toLowerCase()}. Tik voor de uitleg` : "Nog geen score"}
        disabled={!ready}
        onPress={() => {
          click();
          setOpen(true);
        }}
        style={({ pressed }) => [style, pressed && { transform: [{ scale: 0.94 }] }]}
      >
        <ScoreDot score={score} />
      </Pressable>
      <Sheet open={open} onClose={() => setOpen(false)}>
        {ready && <Why items={items} score={score} outfitId={outfitId} />}
      </Sheet>
    </>
  );
}

function Why({ items, score, outfitId }: { items: ClothingItem[]; score: number; outfitId?: string }) {
  const { data: taste, reload } = useTaste(), { height } = useWindowDimensions();
  return (
    <ScrollView style={{ maxHeight: height * 0.7, flexGrow: 0 }} contentContainerStyle={{ gap: space.lg, paddingBottom: space.sm }} showsVerticalScrollIndicator={false}>
      <Text style={type.display} accessibilityRole="header">
        {fitWord(score)}
      </Text>
      <FitCard items={items} outfitId={outfitId} />
      <VerdictRow items={items} taste={taste} onChange={reload} />
    </ScrollView>
  );
}
