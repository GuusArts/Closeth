// Knipt en strijkt een kledingstuk op een foto die net is bekeken, en bewaart de uitsnede naast de foto.
//
// Een eigen functie, want herkennen en knippen samen kosten te veel rekentijd: Supabase stopt een
// functie na twee seconden rekenen. Het knippen vraagt requestCut (_shared/fit/vectors.ts) aan, niet de app.
//
// POST ?path=<foto>&kind=<categorie>&hang=0|1&turn=0-3&mark=<versie>&fabric=<stof>&print=0|1&white=0-1&shop=0|1 met de omtrek uit packMask als inhoud.
// Hangen de mouwen, dan komt er een tweede uitsnede naast te staan met de mouwen wijd, voor 3D (flatOf in _shared/fabric.ts).
// crop=<x>,<y>,<breedte>,<hoogte>&piece=<stuk>: alleen dit deel van de foto; de omtrek gaat dan ook alleen daarover.
// POST { item_id, wipe: Stroke[] } -> { ok }: veeg iets van de uitsnede die er al is (cnn/wipe.ts). Dit vraagt de app zelf.
// turn: zoveel kwartslagen moet de foto eerst met de klok mee; de omtrek is al gedraaid.
import { cutout } from "../_shared/cnn/cutout.ts";
import { decode } from "../_shared/cnn/image.ts";
import { care, type Fabric, filesOf, flatOf, isFabric } from "../_shared/fabric.ts";
import { unpackMask } from "../_shared/cnn/mask.ts";
import { crop, isPiece } from "../_shared/cnn/parts.ts";
import { onPlain } from "../_shared/cnn/plain.ts";
import { refine } from "../_shared/cnn/refine.ts";
import { type Turn, turnPhoto } from "../_shared/cnn/turn.ts";
import { webp } from "../_shared/cnn/webp.ts";
import { isStrokes, readCutout, wipe } from "../_shared/cnn/wipe.ts";
import { HttpError, serve } from "../_shared/http.ts";
import { openClient, userClient, whenSure } from "../_shared/supabase.ts";

/** Veegt weg wat jij niet bij het stuk vindt horen, en hangt het resultaat in de plaats van de oude uitsnede. */
async function sweep(req: Request) {
  const { item_id, wipe: strokes } = await req.json().catch(() => ({}));
  if (typeof item_id !== "string" || !isStrokes(strokes)) throw new HttpError(400, "Geen geldige veeg");
  const { supabase } = await userClient(req);
  const { data: item } = await supabase.from("clothing_items").select("image_path, cutout_path, photos").eq("id", item_id).single();
  if (!item?.cutout_path) throw new HttpError(404, "Kledingstuk niet gevonden");
  const old = item.cutout_path as string, bucket = supabase.storage.from("wardrobe"), { data: file } = await bucket.download(old);
  const sheet = file && (await readCutout(new Uint8Array(await file.arrayBuffer())));
  if (!sheet) throw new HttpError(415, "Deze foto is niet bij te werken. Tik eerst op Bekijk hem opnieuw");
  const left = wipe(sheet, strokes);
  if (!left) throw new HttpError(422, "Dan blijft er niets over");
  const path = `${old.replace(/(-w[a-z0-9]+)?(_h)?\.(png|webp)$/, "")}-w${Date.now().toString(36)}.webp`, ratio = Math.round((left.width / left.height) * 1000) / 1000;
  const { error } = await bucket.upload(path, await webp(left), { contentType: "image/webp" });
  if (error) throw new HttpError(502, "Bewaren lukte niet. Probeer het zo nog eens");
  const cut = { cutout_path: path, cutout_ratio: ratio }, photos = (item.photos ?? []) as { path: string }[];
  const { error: saveError } = await supabase.from("clothing_items")
    .update({ ...cut, photos: photos.length ? photos.map((p) => (p.path === item.image_path ? { ...p, ...cut, wiped: true } : p)) : [{ path: item.image_path, ...cut, wiped: true }] }).eq("id", item_id);
  if (saveError) throw saveError;
  await bucket.remove(filesOf([old]));
  return { ok: true };
}

serve(async (req) => {
  if (req.headers.get("content-type")?.includes("application/json")) return sweep(req);
  const q = new URL(req.url).searchParams, path = q.get("path"), kind = q.get("kind");
  if (!path) throw new HttpError(400, "path ontbreekt");
  const mask = unpackMask(await req.arrayBuffer());
  if (!mask) throw new HttpError(400, "Geen geldige omtrek");
  const { supabase, user } = openClient(req);
  const { data: file } = await whenSure(user, supabase.storage.from("wardrobe").download(path));
  if (!file) throw new HttpError(404, "Foto niet gevonden");

  const turn = (Number(q.get("turn")) & 3) as Turn, whole = decode(new Uint8Array(await file.arrayBuffer()));
  const [x, y, w, h] = (q.get("crop") ?? "").split(",").map((v) => Math.max(0, Math.round(Number(v)) || 0));
  if (q.get("crop") && !(w >= 8 && h >= 8 && x + w <= whole.width && y + h <= whole.height)) throw new HttpError(400, "Dit deel staat niet op de foto");
  const photo = turnPhoto(w ? crop(whole, { x, y, w, h }) : whole, turn), piece = q.get("piece");
  // Alleen stof strijken en recht hangen: bij schoenen en tassen horen schaduw en houding bij de vorm.
  const cloth = kind === "shoes" || kind === "accessory" ? undefined : kind === "bottom" ? "bottom" : "top";
  const fabric = isFabric(q.get("fabric")) ? q.get("fabric") as Fabric : null;
  const press = { ...care(fabric, q.get("shop") === "1"), print: q.get("print") === "1", white: Number(q.get("white")) || 0 };
  const cut = await cutout(photo, onPlain(photo, refine(photo, mask), !cloth), cloth, q.get("hang") === "1", press);
  const none = { cutout_path: null, cutout_ratio: null, quality: 0 };
  if (!cut) return none;
  const [folder, ...rest] = path.split("/");
  // De versie, de stand en de stof in de naam: een telefoon die de vorige uitsnede nog bewaart, haalt zo toch de nieuwe op.
  const mark = q.get("mark")?.replace(/\D/g, "").slice(0, 8);
  const target = `${folder}/cutout/${rest.at(-1)!.replace(/\.\w+$/, "")}${mark ? `-${mark}${turn}` : ""}${w && isPiece(piece) ? `-${piece}` : ""}${fabric ? `-${fabric}` : ""}${cut.spread ? "_h" : ""}.webp`;
  const save = (to: string, file: Uint8Array) => supabase.storage.from("wardrobe").upload(to, file, { contentType: "image/webp", upsert: true });
  const done = await Promise.all([save(target, cut.file), ...(cut.spread ? [save(flatOf(target), cut.spread)] : [])]), error = done.find((d) => d.error)?.error;
  if (error) {
    console.error("uitknippen niet bewaard", path, error.message);
    return none;
  }
  return { cutout_path: target, cutout_ratio: cut.ratio, quality: cut.quality };
});
