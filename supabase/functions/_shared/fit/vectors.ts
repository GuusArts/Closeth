// Zorgt dat stukken een actuele fit_vector hebben; berekent ontbrekende uit de foto.
import type { SupabaseClient } from "../deps.ts";
import { look } from "../cnn/recognize.ts";
import { FIT_VERSION, type FitItem, fitVector } from "./score.ts";

/** Een foto kost ongeveer een halve seconde rekentijd; een functie mag er twee gebruiken. */
const PER_REQUEST = 2;

/** Vult aan wat ontbreekt. Geeft terug hoeveel stukken nog moeten in een volgend verzoek. */
export async function ensureVectors(
  supabase: SupabaseClient,
  items: (FitItem & { id: string; image_path: string | null })[],
  limit = PER_REQUEST,
): Promise<number> {
  const missing = items.filter((i) => i.fit_version !== FIT_VERSION && i.image_path);
  for (const item of missing.slice(0, limit)) {
    let vector: number[] = []; // leeg = foto niet te lezen (bv. webp uit een winkel); niet steeds opnieuw proberen
    const { data } = await supabase.storage.from("wardrobe").download(item.image_path!);
    if (!data) continue;
    if (data.type === "image/jpeg") {
      try {
        vector = fitVector(look(new Uint8Array(await data.arrayBuffer())));
      } catch (err) {
        console.error("foto niet te lezen", item.id, err instanceof Error ? err.message : err);
      }
    }
    item.fit_vector = vector;
    item.fit_version = FIT_VERSION;
    await supabase.from("clothing_items").update({ fit_vector: vector, fit_version: FIT_VERSION }).eq("id", item.id);
  }
  return Math.max(0, missing.length - limit);
}
