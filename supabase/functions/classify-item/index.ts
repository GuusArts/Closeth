// Classificeert een geüpload kledingstuk met een multimodaal AI-model
// (gratis Gemini/OpenRouter, of Claude). Zie _shared/ai.ts.
// POST { item_id: string }
import { aiConfigured, generateStructured } from "../_shared/ai.ts";
import { HttpError, serve } from "../_shared/http.ts";
import { downloadAsBase64, logUsage, usageLast24h, userClient } from "../_shared/supabase.ts";
import { ClassificationSchema, normalizeClassification } from "../_shared/taxonomy.ts";

const DAILY_CLASSIFY_LIMIT = Number(Deno.env.get("DAILY_CLASSIFY_LIMIT") ?? "100");

const SYSTEM = `Je bent een modeexpert die kledingstukken catalogiseert voor een digitale kledingkast.
Je krijgt één foto van een kledingstuk (plat neergelegd, op een hanger of gedragen).
Beschrijf alleen het belangrijkste kledingstuk op de foto. Schat materialen in op basis van
textuur en glans; kies bij twijfel het meest waarschijnlijke materiaal. Seizoenen: kies alle
seizoenen waarin het stuk comfortabel te dragen is (een T-shirt kan bv. lente en zomer zijn,
een wollen jas herfst en winter). Gebruik Nederlandse woorden voor vrije tekstvelden.`;

serve(async (req) => {
  const { item_id } = await req.json().catch(() => ({}));
  if (typeof item_id !== "string") throw new HttpError(400, "item_id ontbreekt");

  const { supabase, userId } = await userClient(req);

  // Gratis modus: geen AI-sleutel, de gebruiker vult de kenmerken zelf in.
  if (!aiConfigured()) {
    throw new HttpError(503, "Automatisch herkennen staat uit (gratis modus). Vul de kenmerken zelf in.");
  }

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
    const image = await downloadAsBase64(supabase, "wardrobe", item.image_path);

    const ai = await generateStructured({
      system: SYSTEM,
      prompt: "Classificeer dit kledingstuk.",
      image,
      schema: ClassificationSchema,
      normalize: normalizeClassification,
      effort: "low",
      maxTokens: 4000,
    });
    const result = ai.data;
    await logUsage(supabase, userId, "classify", ai.usage);

    if (!result.is_clothing) {
      await supabase.from("clothing_items")
        .update({ ai_status: "failed", ai_error: "Geen kledingstuk herkend op de foto" })
        .eq("id", item_id);
      return { ok: false, reason: "not_clothing" };
    }

    const { is_clothing: _ignored, ...fields } = result;
    const update = {
      ...fields,
      warmth: Math.min(5, Math.max(1, Math.round(fields.warmth))),
      seasons: [...new Set(fields.seasons)],
      ai_status: "done" as const,
    };
    const { data: updated, error: updateError } = await supabase
      .from("clothing_items")
      .update(update)
      .eq("id", item_id)
      .select()
      .single();
    if (updateError) throw updateError;

    return { ok: true, item: updated, provider: ai.provider, model: ai.model };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await supabase.from("clothing_items").update({ ai_status: "failed", ai_error: msg.slice(0, 500) }).eq("id", item_id);
    throw err;
  }
});
