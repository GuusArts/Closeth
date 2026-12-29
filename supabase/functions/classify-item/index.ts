// Herkent een geüpload kledingstuk met het eigen neurale netwerk (CNN) en laat het uitknippen (cut-photo).
// Draait volledig in deze twee functies: geen sleutel, geen quotum en geen externe
// dienst die je foto te zien krijgt. Model en training: zie ml/README.md.
//
// POST { item_id: string, keep_fields?: boolean, turn?: true, iron?: true, refresh?: true, piece?: string }
// Een stuk kan meerdere foto's hebben. Per verzoek bekijken we er een (rekentijd);
// zolang er foto's over zijn is het antwoord { ok, pending } en roept de app opnieuw aan.
// Daarna tellen alle foto's samen mee en wordt de mooiste uitsnede de definitieve foto.
// keep_fields: alleen foto's bijwerken, ingevulde kenmerken met rust laten.
// turn: draai de gekozen foto een kwartslag verder en knip hem opnieuw uit. Dan is dat alles wat er gebeurt.
// refresh: bekijk de gekozen foto opnieuw na een verbetering van het netwerk; geeft terug wat er bewaard is. Dit vraagt rate-outfit (fit/fresh.ts).
// iron: strijk de gekozen foto opnieuw, bijvoorbeeld omdat je een andere stof hebt gekozen.
// piece: neem een ander stuk van de gekozen foto (cnn/parts.ts), bijvoorbeeld de broek in plaats van de schoen.
// POST { see: string } -> { piece?, others, pieces: { piece, box }[] }: welke stukken er op deze JPEG-foto staan (base64). Er wordt niets bewaard.
// Komt het stuk uit een winkel (shop_title), dan gaat de naam van de winkel voor op wat het netwerk denkt.
import { Buffer } from "node:buffer";
import { isPiece } from "../_shared/cnn/parts.ts";
import { interpret, look, materialsOf, pieceFor, piecesOn } from "../_shared/cnn/recognize.ts";
import { merge, type Seen, toSeen } from "../_shared/cnn/merge.ts";
import { fabricOf } from "../_shared/fabric.ts";
import { chosen, dropCuts, type Photo, relook, requestCut, wanted } from "../_shared/fit/vectors.ts";
import type { Turn } from "../_shared/cnn/turn.ts";
import { FIT_VERSION, fitVector } from "../_shared/fit/score.ts";
import { HttpError, serve } from "../_shared/http.ts";
import { readTitle, tidyTitle } from "../_shared/title.ts";
import { logUsage, openClient, usageLast24h, whenSure } from "../_shared/supabase.ts";

const DAILY_CLASSIFY_LIMIT = Number(Deno.env.get("DAILY_CLASSIFY_LIMIT") ?? "500");
const MAX_PHOTOS = 5, MAX_SEE = 1_500_000;

serve(async (req) => {
  const { item_id, keep_fields, turn, iron, refresh, piece, see } = await req.json().catch(() => ({}));
  if (typeof item_id !== "string" && typeof see !== "string") throw new HttpError(400, "item_id ontbreekt");

  const { supabase, user } = openClient(req), auth = req.headers.get("Authorization")!;
  const [used, { data: item, error }] = await whenSure(user, Promise.all([
    usageLast24h(supabase, "classify"),
    typeof see === "string" ? { data: null, error: null } : supabase
      .from("clothing_items")
      .select("id, image_path, cutout_path, photos, ai_status, shop_title, brand, category, subcategory, name, materials, warmth, primary_color, fabric, fabric_by_hand")
      .eq("id", item_id)
      .single(),
  ])), userId = await user;

  // Opnieuw bekijken na een verbetering vraag je niet zelf; dat telt niet mee.
  if (refresh !== true && used >= DAILY_CLASSIFY_LIMIT) {
    throw new HttpError(429, "Daglimiet voor classificeren bereikt");
  }

  if (typeof see === "string") {
    if (see.length > MAX_SEE || !/^\/9j\/[A-Za-z0-9+/]+=*$/.test(see)) throw new HttpError(400, "Deze foto is niet te lezen");
    await logUsage(supabase, userId, "classify");
    return piecesOn(new Uint8Array(Buffer.from(see, "base64")));
  }

  if (error || !item) throw new HttpError(404, "Kledingstuk niet gevonden");

  if (turn === true || iron === true || refresh === true || isPiece(piece)) {
    if (!item.image_path) throw new HttpError(404, "Foto niet gevonden");
    if (refresh === true) return { ok: true, pending: 0, seen: await relook(supabase, auth, item_id, item.image_path) };
    await relook(supabase, auth, item_id, item.image_path, isPiece(piece) ? { piece } : turn === true ? { turn: (now) => ((now + 1) % 4) as Turn } : {});
    await logUsage(supabase, userId, "classify");
    return { ok: true, pending: 0 };
  }

  const photos: (Photo & { seen?: Seen; failed?: boolean; /** De uitsnede die vervangen is. */ old?: string })[] =
    (item.photos?.length ? item.photos : [{ path: item.image_path }]).slice(0, MAX_PHOTOS);
  // De winkel of het label zegt waar het van is; dat staat al klaar als het stuk nieuw is.
  const told: string[] = item.shop_title || !item.category ? item.materials ?? [] : [];
  const hint = { ...(item.shop_title && readTitle(item.shop_title)), ...(told[0] && { material: told[0] }) };
  const save = (fields: Record<string, unknown>) => supabase.from("clothing_items").update(fields).eq("id", item_id);

  try {
    const next = photos.find((p) => !p.seen && !p.failed);
    if (next) {
      const { data: file, error: photoError } = await supabase.storage.from("wardrobe").download(next.path);
      if (photoError || !file) throw new HttpError(404, "Foto niet gevonden");
      if (file.type !== "image/jpeg") throw new HttpError(415, "Alleen JPEG-foto's kunnen herkend worden");
      try {
        // Weten we al wat het is, van de winkel, van jou of van de vorige foto, dan zoeken we dat stuk op de foto.
        const prefer = pieceFor(keep_fields ? item.category : undefined, hint.type) ?? photos.find((p) => p.seen && p.piece)?.piece;
        const seen = look(new Uint8Array(await file.arrayBuffer()), wanted(next, prefer)), old = next.cutout_path;
        next.seen = toSeen(seen);
        Object.assign(next, chosen(seen));
        const words = keep_fields ? item : interpret(seen, hint), made = materialsOf(seen);
        // De stof van het stuk als die al vaststaat; anders wat er op deze foto te zien is.
        const fabric = item.fabric_by_hand || keep_fields ? item.fabric ?? fabricOf(item, made) : fabricOf({ ...words, name: item.shop_title ?? words.name }, made);
        // Wat je zelf hebt weggeveegd blijft weg, tot je vraagt hem opnieuw te bekijken.
        if (!(next.wiped && keep_fields)) Object.assign(next, { wiped: undefined }, await requestCut(auth, next.path, seen, interpret(seen, hint).category, { fabric, color: keep_fields ? item.primary_color : interpret(seen, hint).primary_color, shop: next.shop }));
        if (old && old !== next.cutout_path) next.old = old;
      } catch (err) {
        // Een kapotte foto mag de andere niet tegenhouden.
        if (photos.length === 1) throw err;
        console.error("foto overgeslagen", next.path, err instanceof Error ? err.message : err);
        next.failed = true;
      }
      await logUsage(supabase, userId, "classify");
      const pending = photos.filter((p) => !p.seen && !p.failed).length;
      if (pending > 0) {
        const { error: saveError } = await save({ photos, ai_status: "processing", ai_error: null });
        if (saveError) throw saveError;
        return { ok: true, pending };
      }
    }

    const looked = photos.filter((p) => p.seen);
    if (looked.length === 0) throw new HttpError(422, "Geen van de foto's kon gelezen worden");
    const together = merge(looked.map((p) => p.seen!));
    const { is_clothing, confidence, uncertain, ...fields } = interpret(together, { ...hint, piece: looked.find((p) => p.piece)?.piece });
    if (item.shop_title) fields.name = tidyTitle(item.shop_title, item.brand);
    fields.brand ??= item.brand;
    if (told.length > 1) fields.materials = told;
    // Het netwerk kent alleen een pet; een muts is een stuk warmer.
    if (hint.type === "pet" && /muts|beanie|mütze/i.test(item.shop_title)) Object.assign(fields, { subcategory: "muts", warmth: 4, seasons: ["autumn", "winter"] });

    // De beste uitsnede wint; een foto waarop geen kleding te zien is, kan niet winnen.
    const none = (p: { seen?: Seen }) => (p.seen && interpret(merge([p.seen])).is_clothing ? 0 : 1);
    const best = looked.reduce((a, b) => ((b.quality ?? 0) - none(b) > (a.quality ?? 0) - none(a) ? b : a));
    const clean = photos.filter((p) => !p.failed).map(({ seen: _, failed: __, old: ___, ...p }) => p);

    if (!is_clothing && !keep_fields) {
      await save({ photos: clean, ai_status: "failed", ai_error: "Geen kledingstuk herkend op de foto" });
      return { ok: false, reason: "not_clothing" };
    }

    const { data: updated, error: updateError } = await supabase
      .from("clothing_items")
      .update({
        ...(keep_fields ? {} : { ...fields, ...(!item.fabric_by_hand && { fabric: fabricOf({ ...fields, name: item.shop_title ?? fields.name }, materialsOf(together)) }) }),
        photos: clean,
        image_path: best.path,
        cutout_path: best.cutout_path ?? null,
        cutout_ratio: best.cutout_ratio ?? null,
        // Voor de beoordeling van outfits; zo hoeft de foto maar een keer bekeken te worden.
        fit_vector: fitVector(together),
        fit_version: FIT_VERSION,
        ai_status: "done",
        ai_error: null,
      })
      .eq("id", item_id)
      .select()
      .single();
    if (updateError) throw updateError;
    await dropCuts(supabase, [item.cutout_path, ...photos.map((p) => p.old)], clean.map((p) => p.cutout_path));

    return { ok: true, pending: 0, item: updated, confidence, uncertain, quality: best.quality ?? 0 };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    // Een stuk dat al goed was, blijft goed als er een extra foto mislukt.
    await save(keep_fields ? { ai_status: "done" } : { ai_status: "failed", ai_error: msg.slice(0, 500) });
    throw err;
  }
});
