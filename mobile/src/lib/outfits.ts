import { supabase } from "./supabase";

export async function setFavorite(outfitId: string, value: boolean) {
  const { error } = await supabase.from("outfits").update({ is_favorite: value }).eq("id", outfitId);
  if (error) throw error;
}

export async function deleteOutfit(outfitId: string) {
  const { error } = await supabase.from("outfits").delete().eq("id", outfitId);
  if (error) throw error;
}
