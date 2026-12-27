// Bekijkt foto's een keer en bewaart wat de rest van de app nodig heeft:
// de getallen voor het pasmodel en het uitgeknipte kledingstuk.
import type { SupabaseClient } from "../deps.ts";
import { HttpError } from "../http.ts";
import { packMask } from "../cnn/mask.ts";
import { fits, type Piece } from "../cnn/parts.ts";
import { categoryOf, interpret, type Look, look, materialsOf, pieceFor, pressFor, type Wanted } from "../cnn/recognize.ts";
import type { Turn } from "../cnn/turn.ts";
import { type Fabric, fabricOf, filesOf } from "../fabric.ts";
import { FIT_VERSION, type FitItem, fitVector } from "./score.ts";

/** Een foto kost een halve seconde rekentijd, of een hele als er meer stukken op staan. Een tegelijk: de grens is twee seconden, en die tijd kan optellen over verzoeken. */
export const PER_REQUEST = 1;

export interface Photo {
  path: string; cutout_path?: string | null; cutout_ratio?: number | null; quality?: number;
  /** Zoveel kwartslagen met de klok mee staat het stuk op deze foto rechtop. */
  turn?: Turn;
  /** De foto komt van een winkel: al gestreken en goed belicht. */
  shop?: boolean;
  /** De stand is met de hand gekozen; daar komt het netwerk niet meer aan. */
  fixed?: boolean;
  /** Staat er meer op de foto: welk stuk dit is, waar je uit kunt kiezen, en of je dat zelf deed. */
  piece?: Piece; pieces?: Piece[]; picked?: boolean;
  /** Je hebt er zelf iets van weggeveegd (cnn/wipe.ts); vanzelf knippen we hem dan niet meer opnieuw. */
  wiped?: boolean;
}

/** Wat we al weten voor we een foto (opnieuw) bekijken. */
export const wanted = (photo: Photo | undefined, prefer?: Piece): Wanted => ({
  ...(photo?.fixed && { turn: photo.turn ?? 0 }), ...(photo?.picked && photo.piece ? { piece: photo.piece } : prefer && { prefer }),
});
/** Wat er van het kiezen bij de foto bewaard blijft. */
export const chosen = (seen: Look): Pick<Photo, "turn" | "piece" | "pieces"> => ({ turn: seen.turn, piece: seen.pieces || seen.crop ? seen.piece : undefined, pieces: seen.pieces });

type Cut = Pick<Photo, "cutout_path" | "cutout_ratio" | "quality">;

/** Laat cut-photo het kledingstuk uitknippen, namens dezelfde gebruiker (auth = de Authorization-kop van het verzoek). */
export async function requestCut(auth: string, path: string, seen: Look, category?: string | null, known: { fabric?: Fabric | null; color?: string | null; shop?: boolean } = {}): Promise<Cut> {
  const guess = interpret(seen), kind = category ?? guess.category;
  // Twijfelt het netwerk over de soort, dan wel strijken maar de vorm met rust laten.
  const hang = !guess.uncertain.includes("category") && guess.category === kind;
  const { fabric = null, shop = false } = known, { print, white } = pressFor(seen, fabric, known.color ?? guess.primary_color);
  const ask = { path, kind, hang: hang ? "1" : "0", turn: String(seen.turn), mark: String(FIT_VERSION), print: print ? "1" : "0", white: String(white), ...(fabric && { fabric }), ...(shop && { shop: "1" }), ...(seen.crop && { crop: [seen.crop.x, seen.crop.y, seen.crop.w, seen.crop.h].join(), piece: seen.piece! }) };
  const url = `${Deno.env.get("SUPABASE_URL")}/functions/v1/cut-photo?${new URLSearchParams(ask)}`;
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

/** Ruimt uitsnedes op die door een nieuwe vervangen zijn. Pas doen als de nieuwe in de database staat. */
export async function dropCuts(supabase: SupabaseClient, old: (string | null | undefined)[], keep: (string | null | undefined)[]) {
  const gone = [...new Set(old)].filter((p): p is string => Boolean(p) && !keep.includes(p));
  if (gone.length) await supabase.storage.from("wardrobe").remove(filesOf(gone));
}

const KEEP = ["name", "category", "subcategory", "primary_color", "colors", "pattern", "materials", "seasons", "formality", "warmth"] as const;
type Known = Partial<Record<(typeof KEEP)[number], unknown>> & { shop_title?: string | null };
type Words = Parameters<typeof fabricOf>[0];

/** Alle kenmerken zoals het netwerk ze ziet. */
function pickFields(seen: Look): Known {
  const next = interpret(seen);
  return Object.fromEntries(KEEP.map((k) => [k, next[k]]));
}

/**
 * Welke kenmerken mogen opnieuw? Wat nog leeg is, en alles als de foto net rechtop is gezet en er nog precies staat wat
 * het netwerk van de vorige stand maakte. Wat je zelf hebt ingevuld blijft staan.
 */
function renew(now: Known, seen: Look): Known {
  const next = interpret(seen) as Known & ReturnType<typeof interpret>;
  if (now.shop_title || !next.is_clothing) return {};
  const was = seen.before && interpret(seen.before);
  // Zat er eerst een broek aan de schoen vast, dan telt alleen of je de soort zelf hebt veranderd: de kleur kan net anders uitvallen.
  const untouched = was && was.category === now.category && (seen.crop ? was.subcategory === now.subcategory : was.name === now.name);
  const category = now.category ?? categoryOf(now.subcategory as string) ?? (next.uncertain.includes("category") ? undefined : next.category);
  if (!untouched && category !== next.category) return category && !now.category ? { category } : {};
  const empty = (v: unknown) => v === null || v === undefined || (Array.isArray(v) && v.length === 0);
  return Object.fromEntries(KEEP.filter((k) => untouched || empty(now[k])).map((k) => [k, next[k]]));
}

/** Bekijkt de gekozen foto van een stuk opnieuw en bewaart uitsnede en getallen. turn: zet hem met de hand in deze stand. piece: neem dit stuk van de foto. */
export async function relook(supabase: SupabaseClient, auth: string, id: string, path: string, { turn, piece }: { turn?: (now: Turn) => Turn; piece?: Piece } = {}): Promise<Record<string, unknown>> {
  const [{ data: file }, { data: now }] = await Promise.all([
    supabase.storage.from("wardrobe").download(path),
    supabase.from("clothing_items").select(`${KEEP.join(", ")}, shop_title, photos, cutout_path, fabric, fabric_by_hand`).eq("id", id).single(),
  ]);
  // Leeg = foto niet te lezen (bv. webp uit een winkel, of verwijderd); niet steeds opnieuw proberen.
  let seen: Record<string, unknown> = { fit_vector: [], fit_version: FIT_VERSION };
  const row = (now ?? {}) as unknown as Known & { photos?: Photo[] | null; cutout_path?: string | null; fabric?: Fabric | null; fabric_by_hand?: boolean };
  if (file?.type === "image/jpeg") {
    try {
      const photos: Photo[] = row.photos?.length ? row.photos : [{ path }], photo = photos.find((p) => p.path === path);
      const from = photo?.turn ?? 0, by = wanted(photo, photo?.shop || row.shop_title ? pieceFor(row.category as string) : undefined);
      // De stand die we hadden mee: zo is te zien of de naam nog van het netwerk was, of van jou.
      const looked = look(new Uint8Array(await file.arrayBuffer()), piece ? { piece } : turn ? { ...by, ...(photo?.piece && { piece: photo.piece }), turn: turn(from), from } : { from, stale: !photo?.piece, ...by });
      if (piece && !fits(looked.piece, piece)) throw new HttpError(422, "Dat stuk vind ik niet op deze foto");
      // Koos je zelf een ander stuk, dan klopt er niets meer van wat er stond.
      const fields = piece && !row.shop_title ? pickFields(looked) : renew(row, looked);
      const fabric = row.fabric_by_hand && row.fabric ? row.fabric : fabricOf({ ...row, ...fields } as Words, materialsOf(looked));
      const mine = photo?.wiped && photo.cutout_path && !piece && !turn;
      const cut = mine ? { cutout_path: photo.cutout_path, cutout_ratio: photo.cutout_ratio, quality: photo.quality } : await requestCut(auth, path, looked, (fields.category ?? row.category) as string | null, { fabric, color: (fields.primary_color ?? row.primary_color) as string | null, shop: photo?.shop });
      seen = {
        ...fields, fabric, cutout_path: cut.cutout_path, cutout_ratio: cut.cutout_ratio, fit_vector: fitVector(looked), fit_version: FIT_VERSION,
        photos: photos.map((p) => (p === photo ? { ...p, ...cut, ...chosen(looked), ...(!mine && { wiped: undefined }), ...(turn && { fixed: true }), ...(piece && { picked: true, fixed: undefined }) } : p)),
      };
    } catch (err) {
      if (err instanceof HttpError) throw err; // de server was te druk; aan de foto ligt het niet
      console.error("foto niet te lezen", id, err instanceof Error ? err.message : err);
    }
  }
  const { error } = await supabase.from("clothing_items").update(seen).eq("id", id);
  if (error) throw error;
  if ("cutout_path" in seen) await dropCuts(supabase, [row.cutout_path], [seen.cutout_path as string | null]);
  return seen;
}

/** Vult aan wat ontbreekt. Geeft terug hoeveel stukken nog moeten in een volgend verzoek. */
export async function ensureVectors(
  supabase: SupabaseClient,
  auth: string,
  items: (FitItem & { id: string; image_path: string | null })[],
  limit = PER_REQUEST,
): Promise<number> {
  const missing = items.filter((i) => i.fit_version !== FIT_VERSION && i.image_path);
  for (const item of missing.slice(0, limit)) Object.assign(item, await relook(supabase, auth, item.id, item.image_path!));
  return Math.max(0, missing.length - limit);
}
