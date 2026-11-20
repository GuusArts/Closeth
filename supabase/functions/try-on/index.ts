// Virtueel passen: zet de kledingstukken van een outfit op een foto van de gebruiker.
// POST { outfit_id: string, photo_path?: string }
//
// Provider: FASHN v1.6 via fal.ai (commercieel bruikbaar, ~$0.075 per kledingstuk).
// Kledingstukken worden één voor één aangebracht: het resultaat van stap N is de
// modelfoto voor stap N+1 (eerst onderstuk, dan bovenstuk, dan jas).
import { HttpError, serve } from "../_shared/http.ts";
import { logUsage, usageLast24h, userClient } from "../_shared/supabase.ts";

const FAL_KEY = Deno.env.get("FAL_KEY");
const FAL_ENDPOINT = Deno.env.get("FAL_TRYON_ENDPOINT") ?? "fal-ai/fashn/tryon/v1.6";
const SIGNED_URL_TTL = 600; // seconden

type Garment = { image_path: string; category: string };
type FashnCategory = "tops" | "bottoms" | "one-pieces";

// Volgorde waarin lagen worden aangebracht + mapping naar FASHN-categorie.
const LAYERS: { category: string; fashn: FashnCategory }[] = [
  { category: "dress", fashn: "one-pieces" },
  { category: "bottom", fashn: "bottoms" },
  { category: "top", fashn: "tops" },
  { category: "outerwear", fashn: "tops" },
];

async function falTryOn(modelImage: string, garmentImage: string, category: FashnCategory): Promise<string> {
  const res = await fetch(`https://fal.run/${FAL_ENDPOINT}`, {
    method: "POST",
    headers: { Authorization: `Key ${FAL_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model_image: modelImage,
      garment_image: garmentImage,
      category,
      mode: "balanced",
      garment_photo_type: "auto",
      output_format: "jpeg",
    }),
  });
  if (!res.ok) {
    console.error("fal error", res.status, await res.text());
    throw new HttpError(502, "Virtueel passen is mislukt bij de provider");
  }
  const out = await res.json() as { images?: { url: string }[] };
  const url = out.images?.[0]?.url;
  if (!url) throw new HttpError(502, "Provider gaf geen afbeelding terug");
  return url;
}

serve(async (req) => {
  if (!FAL_KEY) throw new HttpError(503, "Virtueel passen is nog niet geconfigureerd (FAL_KEY ontbreekt)");

  const body = await req.json().catch(() => ({}));
  const outfitId = body.outfit_id;
  if (typeof outfitId !== "string") throw new HttpError(400, "outfit_id ontbreekt");

  const { supabase, userId } = await userClient(req);

  const { data: profile } = await supabase
    .from("profiles")
    .select("default_photo_path, daily_tryon_limit")
    .eq("id", userId)
    .single();

  const photoPath: string | undefined = typeof body.photo_path === "string"
    ? body.photo_path
    : profile?.default_photo_path ?? undefined;
  if (!photoPath) throw new HttpError(400, "Upload eerst een foto van jezelf");

  const limit = profile?.daily_tryon_limit ?? 5;
  if ((await usageLast24h(supabase, "tryon")) >= limit) {
    throw new HttpError(429, `Je hebt je daglimiet van ${limit} keer passen bereikt`);
  }

  const { data: links, error } = await supabase
    .from("outfit_items")
    .select("clothing_items ( image_path, category )")
    .eq("outfit_id", outfitId);
  if (error) throw error;

  const garments = (links ?? [])
    .map((l) => l.clothing_items as unknown as Garment | null)
    .filter((g): g is Garment => Boolean(g));

  const steps = LAYERS.flatMap((layer) =>
    garments.filter((g) => g.category === layer.category).map((g) => ({ ...g, fashn: layer.fashn }))
  );
  if (steps.length === 0) throw new HttpError(400, "Deze outfit bevat geen kleding die gepast kan worden");

  const { data: tryon, error: insertError } = await supabase
    .from("tryon_results")
    .insert({ user_id: userId, outfit_id: outfitId, photo_path: photoPath, provider: FAL_ENDPOINT })
    .select()
    .single();
  if (insertError) throw insertError;

  try {
    await logUsage(supabase, userId, "tryon");

    const signed = async (bucket: string, path: string) => {
      const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, SIGNED_URL_TTL);
      if (error || !data) throw new HttpError(404, `Afbeelding niet gevonden: ${path}`);
      return data.signedUrl;
    };

    let current = await signed("photos", photoPath);
    for (const step of steps) {
      current = await falTryOn(current, await signed("wardrobe", step.image_path), step.fashn);
    }

    // Resultaat opslaan in eigen storage (provider-URL's verlopen).
    const img = await fetch(current);
    if (!img.ok) throw new HttpError(502, "Kon resultaat niet ophalen");
    const resultPath = `${userId}/tryon/${tryon.id}.jpg`;
    const { error: uploadError } = await supabase.storage
      .from("photos")
      .upload(resultPath, await img.arrayBuffer(), { contentType: "image/jpeg", upsert: true });
    if (uploadError) throw uploadError;

    const { data: done, error: updateError } = await supabase
      .from("tryon_results")
      .update({ status: "done", result_path: resultPath })
      .eq("id", tryon.id)
      .select()
      .single();
    if (updateError) throw updateError;

    const { data: url } = await supabase.storage.from("photos").createSignedUrl(resultPath, 3600);
    return { tryon: done, result_url: url?.signedUrl, skipped: garments.length - steps.length };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await supabase.from("tryon_results").update({ status: "failed", error: msg.slice(0, 500) }).eq("id", tryon.id);
    throw err;
  }
});
