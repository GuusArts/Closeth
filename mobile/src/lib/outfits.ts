import { supabase } from "./supabase";
import type { ClothingItem } from "./types";

export async function setFavorite(outfitId: string, value: boolean) {
  const { error } = await supabase.from("outfits").update({ is_favorite: value }).eq("id", outfitId);
  if (error) throw error;
}

export async function deleteOutfit(outfitId: string) {
  const { error } = await supabase.from("outfits").delete().eq("id", outfitId);
  if (error) throw error;
}

const ORDER = ["dress", "top", "bottom", "outerwear", "shoes", "accessory"];

/** Bewaart een zelf samengestelde outfit en geeft het id terug. */
export async function saveOutfit(userId: string, items: ClothingItem[], opts: { name?: string; occasion?: string } = {}): Promise<string> {
  const ordered = [...items].sort((a, b) => ORDER.indexOf(a.category ?? "") - ORDER.indexOf(b.category ?? ""));
  const short = (i?: ClothingItem) => (i?.subcategory ?? i?.name ?? "outfit").toLowerCase();
  const auto = ordered.length > 1 ? `${short(ordered[0])} met ${short(ordered[1])}` : short(ordered[0]);
  const { data, error } = await supabase
    .from("outfits")
    .insert({ user_id: userId, name: opts.name?.trim() || auto[0].toUpperCase() + auto.slice(1), occasion: opts.occasion ?? null, source: "manual" })
    .select("id")
    .single();
  if (error) throw error;
  const { error: linkError } = await supabase
    .from("outfit_items")
    .insert(ordered.map((item, position) => ({ outfit_id: data.id, item_id: item.id, user_id: userId, position })));
  if (linkError) throw linkError;
  return data.id;
}
