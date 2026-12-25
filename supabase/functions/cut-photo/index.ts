// Knipt en strijkt een kledingstuk op een foto die net is bekeken, en bewaart de uitsnede naast de foto.
//
// Een eigen functie, want herkennen en knippen samen kosten te veel rekentijd: Supabase stopt een
// functie na twee seconden rekenen. Wordt aangeroepen door requestCut (_shared/fit/vectors.ts), niet door de app.
//
// POST ?path=<foto>&kind=<categorie>&hang=0|1&turn=0-3&mark=<versie> met de omtrek uit packMask als inhoud.
// turn: zoveel kwartslagen moet de foto eerst met de klok mee; de omtrek is al gedraaid.
import { cutout } from "../_shared/cnn/cutout.ts";
import { decode } from "../_shared/cnn/image.ts";
import { unpackMask } from "../_shared/cnn/mask.ts";
import { refine } from "../_shared/cnn/refine.ts";
import { type Turn, turnPhoto } from "../_shared/cnn/turn.ts";
import { HttpError, serve } from "../_shared/http.ts";
import { userClient } from "../_shared/supabase.ts";

serve(async (req) => {
  const q = new URL(req.url).searchParams, path = q.get("path"), kind = q.get("kind");
  if (!path) throw new HttpError(400, "path ontbreekt");
  const mask = unpackMask(await req.arrayBuffer());
  if (!mask) throw new HttpError(400, "Geen geldige omtrek");
  const { supabase } = await userClient(req);
  const { data: file } = await supabase.storage.from("wardrobe").download(path);
  if (!file) throw new HttpError(404, "Foto niet gevonden");

  const turn = (Number(q.get("turn")) & 3) as Turn, photo = turnPhoto(decode(new Uint8Array(await file.arrayBuffer())), turn);
  // Alleen stof strijken en recht hangen: bij schoenen en tassen horen schaduw en houding bij de vorm.
  const cloth = kind === "shoes" || kind === "accessory" ? undefined : kind === "bottom" ? "bottom" : "top";
  const cut = await cutout(photo, refine(photo, mask), cloth, q.get("hang") === "1");
  const none = { cutout_path: null, cutout_ratio: null, quality: 0 };
  if (!cut) return none;
  const [folder, ...rest] = path.split("/");
  // De versie en de stand in de naam: een telefoon die de vorige uitsnede nog bewaart, haalt zo toch de nieuwe op.
  const mark = q.get("mark")?.replace(/\D/g, "").slice(0, 8);
  const target = `${folder}/cutout/${rest.at(-1)!.replace(/\.\w+$/, "")}${mark ? `-${mark}${turn}` : ""}.png`;
  const { error } = await supabase.storage.from("wardrobe").upload(target, cut.png, { contentType: "image/png", upsert: true });
  if (error) {
    console.error("uitknippen niet bewaard", path, error.message);
    return none;
  }
  return { cutout_path: target, cutout_ratio: cut.ratio, quality: cut.quality };
});
