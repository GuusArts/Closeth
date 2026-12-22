// Herkent een geüpload kledingstuk met het eigen neurale netwerk (CNN).
// Draait volledig in deze functie: geen sleutel, geen quotum en geen externe
// dienst die je foto te zien krijgt. Model en training: zie ml/README.md.
// POST { item_id: string }
import { interpret, look } from "../_shared/cnn/recognize.ts";
import { FIT_VERSION, fitVector } from "../_shared/fit/score.ts";
import { HttpError, serve } from "../_shared/http.ts";
import { logUsage, usageLast24h, userClient } from "../_shared/supabase.ts";

const DAILY_CLASSIFY_LIMIT = Number(Deno.env.get("DAILY_CLASSIFY_LIMIT") ?? "500");

serve(async (req) => {
  const { item_id } = await req.json().catch(() => ({}));
  if (typeof item_id !== "string") throw new HttpError(400, "item_id ontbreekt");

  const { supabase, userId } = await userClient(req);

  if ((await usageLast24h(supabase, "classify")) >= DAILY_CLASSIFY_LIMIT) {
    throw new HttpError(429, "Daglimiet voor classificeren bereikt");
  }

  const { data: item, error } = await supabase
    .from("clothing_items")
    .select("id, image_path")
    .eq("id", item_id)
    .single();
  if (error || !item) throw new HttpError(404, "Kledingstuk niet gevonden");

  await supabase.from("clothing_items").update({ ai_status: "processing", ai_error: null }).eq("id", item_id);

  try {
    const { data: photo, error: photoError } = await supabase.storage.from("wardrobe").download(item.image_path);
    if (photoError || !photo) throw new HttpError(404, "Foto niet gevonden");
    if (photo.type !== "image/jpeg") throw new HttpError(415, "Alleen JPEG-foto's kunnen herkend worden");

    const seen = look(new Uint8Array(await photo.arrayBuffer()));
    const result = interpret(seen);
    await logUsage(supabase, userId, "classify");

    if (!result.is_clothing) {
      await supabase.from("clothing_items")
        .update({ ai_status: "failed", ai_error: "Geen kledingstuk herkend op de foto" })
        .eq("id", item_id);
      return { ok: false, reason: "not_clothing" };
    }

    const { is_clothing: _, confidence, uncertain, ...fields } = result;
    const update = {
      ...fields,
      // Voor de beoordeling van outfits (rate-outfit); zo hoeft de foto maar een keer bekeken te worden.
      fit_vector: fitVector(seen),
      fit_version: FIT_VERSION,
      ai_status: "done" as const,
    };
    const { data: updated, error: updateError } = await supabase
      .from("clothing_items")
      .update(update)
      .eq("id", item_id)
      .select()
      .single();
    if (updateError) throw updateError;

    return { ok: true, item: updated, confidence, uncertain };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await supabase.from("clothing_items").update({ ai_status: "failed", ai_error: msg.slice(0, 500) }).eq("id", item_id);
    throw err;
  }
});
