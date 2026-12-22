// Bekijkt foto's een keer en bewaart wat de rest van de app nodig heeft:
// de getallen voor het pasmodel en het uitgeknipte kledingstuk.
import type { SupabaseClient } from "../deps.ts";
import { cutout } from "../cnn/cutout.ts";
import { look } from "../cnn/recognize.ts";
import { FIT_VERSION, type FitItem, fitVector } from "./score.ts";

/** Een foto kost ongeveer een halve seconde rekentijd. Een tegelijk: de grens is twee seconden, en die tijd kan optellen over verzoeken. */
export const PER_REQUEST = 1;

export interface Seen { fit_vector: number[]; fit_version: number; cutout_path: string | null; cutout_ratio: number | null }

/** Zet om wat het netwerk zag, en bewaart de uitgeknipte foto naast het origineel. */
export async function keep(
  supabase: SupabaseClient,
  item: { id: string; image_path: string },
  seen: ReturnType<typeof look>,
): Promise<Seen> {
  const result: Seen = { fit_vector: fitVector(seen), fit_version: FIT_VERSION, cutout_path: null, cutout_ratio: null };
  const cut = seen.mask && await cutout(seen.photo, seen.mask);
  if (cut) {
    const path = `${item.image_path.split("/")[0]}/cutout/${item.id}.png`;
    const { error } = await supabase.storage.from("wardrobe").upload(path, cut.png, { contentType: "image/png", upsert: true });
    if (error) console.error("uitknippen niet bewaard", item.id, error.message);
    else Object.assign(result, { cutout_path: path, cutout_ratio: cut.ratio });
  }
  return result;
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
        seen = await keep(supabase, { id: item.id, image_path: item.image_path! }, look(new Uint8Array(await data.arrayBuffer())));
      } catch (err) {
        console.error("foto niet te lezen", item.id, err instanceof Error ? err.message : err);
      }
    }
    Object.assign(item, seen);
    await supabase.from("clothing_items").update(seen).eq("id", item.id);
  }
  return Math.max(0, missing.length - limit);
}
