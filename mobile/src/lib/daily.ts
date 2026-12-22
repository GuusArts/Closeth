// Dagelijks gebruik: wat je draagt en wat je van combinaties vindt.
import { supabase } from "./supabase";

/** Vandaag in je eigen tijdzone, als jjjj-mm-dd. */
export function localDay(date = new Date()): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

const DAY = 86_400_000;
/** "vandaag", "gisteren", "3 dagen geleden" of een datum. */
export function dayLabel(day: string): string {
  const ago = Math.round((Date.parse(localDay()) - Date.parse(day)) / DAY);
  if (ago === 0) return "vandaag";
  if (ago === 1) return "gisteren";
  if (ago > 1 && ago < 7) return `${ago} dagen geleden`;
  return new Date(`${day}T12:00:00`).toLocaleDateString("nl-NL", { weekday: "short", day: "numeric", month: "long" });
}

/** Noteert dat je deze stukken vandaag draagt. Nog een keer tikken telt niet dubbel. */
export async function wear(itemIds: string[], outfitId?: string, day = localDay()) {
  const { error } = await supabase
    .from("wears")
    .upsert(itemIds.map((item_id) => ({ item_id, worn_on: day, outfit_id: outfitId ?? null })), { onConflict: "user_id,worn_on,item_id" });
  if (error) throw error;
}

export async function unwear(itemIds: string[], day = localDay()) {
  const { error } = await supabase.from("wears").delete().eq("worn_on", day).in("item_id", itemIds);
  if (error) throw error;
}

export type Verdict = "like" | "dislike" | "never";

/** Bewaart je oordeel over een combinatie; null haalt het weg. */
export async function setVerdict(itemIds: string[], verdict: Verdict | null) {
  const item_ids = [...new Set(itemIds)].sort();
  const { error } = verdict
    ? await supabase.from("taste").upsert({ item_ids, verdict, created_at: new Date().toISOString() }, { onConflict: "user_id,item_ids" })
    : await supabase.from("taste").delete().eq("item_ids", `{${item_ids.join(",")}}`);
  if (error) throw error;
}
