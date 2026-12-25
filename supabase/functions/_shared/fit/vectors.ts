// Bekijkt foto's een keer en bewaart wat de rest van de app nodig heeft:
// de getallen voor het pasmodel en het uitgeknipte kledingstuk.
import type { SupabaseClient } from "../deps.ts";
import { cutout } from "../cnn/cutout.ts";
import { refine } from "../cnn/refine.ts";
import { interpret, look } from "../cnn/recognize.ts";
import { FIT_VERSION, type FitItem, fitVector } from "./score.ts";

/** Een foto kost ongeveer een halve seconde rekentijd. Een tegelijk: de grens is twee seconden, en die tijd kan optellen over verzoeken. */
export const PER_REQUEST = 1;

export interface Photo { path: string; cutout_path?: string | null; cutout_ratio?: number | null; quality?: number }
export interface Seen { fit_vector: number[]; fit_version: number; cutout_path: string | null; cutout_ratio: number | null }

/** Knipt het kledingstuk uit een foto en bewaart de uitsnede naast het origineel. */
export async function cutPhoto(supabase: SupabaseClient, path: string, seen: ReturnType<typeof look>, category?: string | null): Promise<Omit<Photo, "path">> {
  // Alleen stof strijken en recht hangen: bij schoenen en tassen horen schaduw en houding bij de vorm.
  const guess = interpret(seen), kind = category ?? guess.category;
  const cloth = kind === "shoes" || kind === "accessory" ? undefined : kind === "bottom" ? "bottom" : "top";
  // Twijfelt het netwerk over de soort, dan wel strijken maar de vorm met rust laten.
  const hang = !guess.uncertain.includes("category") && guess.category === kind;
  const cut = await cutout(seen.photo, refine(seen.photo, seen.mask), cloth, hang);
  const none = { cutout_path: null, cutout_ratio: null, quality: 0 };
  if (!cut) return none;
  const [folder, ...rest] = path.split("/");
  const target = `${folder}/cutout/${rest.at(-1)!.replace(/\.\w+$/, "")}.png`;
  const { error } = await supabase.storage.from("wardrobe").upload(target, cut.png, { contentType: "image/png", upsert: true });
  if (error) {
    console.error("uitknippen niet bewaard", path, error.message);
    return none;
  }
  return { cutout_path: target, cutout_ratio: cut.ratio, quality: cut.quality };
}

/** Vult aan wat ontbreekt. Geeft terug hoeveel stukken nog moeten in een volgend verzoek. */
export async function ensureVectors(
  supabase: SupabaseClient,
  items: (FitItem & { id: string; image_path: string | null })[],
  limit = PER_REQUEST,
): Promise<number> {
  const missing = items.filter((i) => i.fit_version !== FIT_VERSION && i.image_path);
  for (const item of missing.slice(0, limit)) {
    const { data } = await supabase.storage.from("wardrobe").download(item.image_path!);
    // Leeg = foto niet te lezen (bv. webp uit een winkel, of verwijderd); niet steeds opnieuw proberen.
    let seen: Partial<Seen> = { fit_vector: [], fit_version: FIT_VERSION };
    if (data?.type === "image/jpeg") {
      try {
        const looked = look(new Uint8Array(await data.arrayBuffer()));
        const { quality: _, ...cut } = await cutPhoto(supabase, item.image_path!, looked, item.category);
        seen = { ...cut, fit_vector: fitVector(looked), fit_version: FIT_VERSION } as Seen;
      } catch (err) {
        console.error("foto niet te lezen", item.id, err instanceof Error ? err.message : err);
      }
    }
    Object.assign(item, seen);
    await supabase.from("clothing_items").update(seen).eq("id", item.id);
  }
  return Math.max(0, missing.length - limit);
}
