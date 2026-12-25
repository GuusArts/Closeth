// Bekijkt foto's een keer en bewaart wat de rest van de app nodig heeft:
// de getallen voor het pasmodel en het uitgeknipte kledingstuk.
import type { SupabaseClient } from "../deps.ts";
import { HttpError } from "../http.ts";
import { packMask } from "../cnn/mask.ts";
import { interpret, look } from "../cnn/recognize.ts";
import { FIT_VERSION, type FitItem, fitVector } from "./score.ts";

/** Een foto kost ongeveer een halve seconde rekentijd. Een tegelijk: de grens is twee seconden, en die tijd kan optellen over verzoeken. */
export const PER_REQUEST = 1;

export interface Photo { path: string; cutout_path?: string | null; cutout_ratio?: number | null; quality?: number }
export interface Seen { fit_vector: number[]; fit_version: number; cutout_path: string | null; cutout_ratio: number | null }

type Cut = Omit<Photo, "path">;

/** Laat cut-photo het kledingstuk uitknippen, namens dezelfde gebruiker (auth = de Authorization-kop van het verzoek). */
export async function requestCut(auth: string, path: string, seen: ReturnType<typeof look>, category?: string | null): Promise<Cut> {
  const guess = interpret(seen), kind = category ?? guess.category;
  // Twijfelt het netwerk over de soort, dan wel strijken maar de vorm met rust laten.
  const hang = !guess.uncertain.includes("category") && guess.category === kind;
  const url = `${Deno.env.get("SUPABASE_URL")}/functions/v1/cut-photo?${new URLSearchParams({ path, kind, hang: hang ? "1" : "0" })}`;
  const headers = { Authorization: auth, apikey: Deno.env.get("SUPABASE_ANON_KEY")!, "Content-Type": "application/octet-stream" };
  const body = packMask(seen.mask);
  // Als twee foto's toevallig op dezelfde server landen kan de rekentijd op raken; even later gaat het wel.
  for (let turn = 0; turn < 4; turn++) {
    if (turn) await new Promise((r) => setTimeout(r, 300 + Math.random() * 900 * turn));
    const res = await fetch(url, { method: "POST", headers, body });
    if (res.ok) return await res.json();
    const why = await res.text();
    console.error("uitknippen mislukt", res.status, path, why.slice(0, 200));
    if (res.status < 500 && res.status !== 429) break;
  }
  throw new HttpError(503, "Uitknippen lukte niet. Probeer het zo nog eens");
}

/** Vult aan wat ontbreekt. Geeft terug hoeveel stukken nog moeten in een volgend verzoek. */
export async function ensureVectors(
  supabase: SupabaseClient,
  auth: string,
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
        const { quality: _, ...cut } = await requestCut(auth, item.image_path!, looked, item.category);
        seen = { ...cut, fit_vector: fitVector(looked), fit_version: FIT_VERSION } as Seen;
      } catch (err) {
        if (err instanceof HttpError) throw err; // de server was te druk; aan de foto ligt het niet
        console.error("foto niet te lezen", item.id, err instanceof Error ? err.message : err);
      }
    }
    Object.assign(item, seen);
    await supabase.from("clothing_items").update(seen).eq("id", item.id);
  }
  return Math.max(0, missing.length - limit);
}
