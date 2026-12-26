// Dagelijks gebruik: wat je draagt, wat je klaarlegt, wat in de was zit en wat je van combinaties vindt.
import { wardrobeChanged } from "./changes";
import { supabase } from "./supabase";
import type { Plan } from "./types";

/** Vandaag in je eigen tijdzone, als jjjj-mm-dd. */
export function localDay(date = new Date()): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

const DAY = 86_400_000;
/** "vandaag", "gisteren", "3 dagen geleden" of een datum. */
export function dayLabel(day: string): string {
  const ago = Math.round((Date.parse(localDay()) - Date.parse(day)) / DAY);
  if (ago === -1) return "morgen";
  if (ago === 0) return "vandaag";
  if (ago === 1) return "gisteren";
  if (ago > 1 && ago < 7) return `${ago} dagen geleden`;
  return new Date(`${day}T12:00:00`).toLocaleDateString("nl-NL", { weekday: "short", day: "numeric", month: "long" });
}

export const tomorrow = () => localDay(new Date(Date.now() + DAY));

/** Noteert dat je dit vandaag draagt. Je draagt een ding tegelijk: wat er eerder voor die dag stond, vervalt. */
export async function wear(itemIds: string[], outfitId?: string, day = localDay()) {
  const { error: old } = await supabase.from("wears").delete().eq("worn_on", day).not("item_id", "in", `(${itemIds.join(",")})`);
  if (old) throw old;
  const { error } = await supabase
    .from("wears")
    .upsert(itemIds.map((item_id) => ({ item_id, worn_on: day, outfit_id: outfitId ?? null })), { onConflict: "user_id,worn_on,item_id" });
  if (error) throw error;
}

export async function unwear(itemIds: string[], day = localDay()) {
  const { error } = await supabase.from("wears").delete().eq("worn_on", day).in("item_id", itemIds);
  if (error) throw error;
}

/** Wat je op deze dag aanhebt, en wat ervoor klaarligt. */
export async function dayOf(day: string): Promise<{ worn: string[]; plan?: Plan }> {
  const [wears, plans] = await Promise.all([
    supabase.from("wears").select("item_id").eq("worn_on", day),
    supabase.from("plans").select("day, item_ids, occasion").eq("day", day).maybeSingle(),
  ]);
  return { worn: (wears.data ?? []).map((w) => w.item_id as string), plan: (plans.data as Plan | null) ?? undefined };
}

/** Legt een outfit klaar voor een dag; wat er lag, gaat weer terug. */
export async function layOut(itemIds: string[], day: string, occasion?: string) {
  const { error } = await supabase.from("plans").upsert({ day, item_ids: itemIds, occasion: occasion ?? null }, { onConflict: "user_id,day" });
  if (error) throw error;
}
export async function putBack(day: string) {
  const { error } = await supabase.from("plans").delete().eq("day", day);
  if (error) throw error;
}

/** In de was, of weer schoon. */
export async function setWash(itemIds: string[], inWash: boolean) {
  if (!itemIds.length) return;
  const { error } = await supabase.from("clothing_items").update({ in_wash: inWash }).in("id", itemIds);
  if (error) throw error;
  wardrobeChanged();
}
/** Wat je na een dag dragen wast; een jas, riem of schoen niet. */
export const washable = (i: { category?: string | null }) => ["top", "bottom", "dress"].includes(i.category ?? "");

export type Verdict = "like" | "dislike" | "never";

/** Bewaart je oordeel over een combinatie; null haalt het weg. */
export async function setVerdict(itemIds: string[], verdict: Verdict | null) {
  const item_ids = [...new Set(itemIds)].sort();
  const { error } = verdict
    ? await supabase.from("taste").upsert({ item_ids, verdict, created_at: new Date().toISOString() }, { onConflict: "user_id,item_ids" })
    : await supabase.from("taste").delete().eq("item_ids", `{${item_ids.join(",")}}`);
  if (error) throw error;
}
