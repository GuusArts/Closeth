// Virtueel passen: zet de kledingstukken van een outfit op een foto van de gebruiker.
// POST { outfit_id: string, photo_path?: string }
//
// Providers (secret TRYON_PROVIDER):
//  - "hf"  (standaard, gratis): de publieke IDM-VTON Hugging Face Space.
//          Alleen bovenstukken/jassen. Licentie CC BY-NC-SA: prima voor
//          persoonlijk gebruik, NIET voor een commerciële app. Optioneel
//          HF_TOKEN (gratis HF-account) voor meer GPU-quotum.
//  - "fal" (betaald, ~$0.075 per stuk): FASHN v1.6 via fal.ai, commercieel
//          bruikbaar, ondersteunt ook broeken/rokken en jurken. Vereist FAL_KEY.
//
// Kledingstukken worden één voor één aangebracht: het resultaat van stap N is de
// modelfoto voor stap N+1.
import { HttpError, serve } from "../_shared/http.ts";
import { logUsage, usageLast24h, userClient } from "../_shared/supabase.ts";

const PROVIDER = (Deno.env.get("TRYON_PROVIDER") ?? "hf").toLowerCase();
const SIGNED_URL_TTL = 600; // seconden

type Garment = { image_path: string | null; category: string; subcategory: string | null; name: string | null };
type Step = Omit<Garment, "image_path"> & { image_path: string; kind: "tops" | "bottoms" | "one-pieces" };

interface Provider {
  /** Welke categorieën deze provider kan aanbrengen, in volgorde van aankleden. */
  layers: { category: string; kind: Step["kind"] }[];
  label: string;
  apply(modelImageUrl: string, garmentUrl: string, step: Step): Promise<string>;
  fetchResult(url: string): Promise<Response>;
}

// ---------------------------------------------------------------------------
// Hugging Face Space (gratis)
// ---------------------------------------------------------------------------
const HF_SPACE = Deno.env.get("HF_SPACE_URL") ?? "https://yisol-idm-vton.hf.space";
const HF_TOKEN = Deno.env.get("HF_TOKEN");
const hfHeaders: Record<string, string> = HF_TOKEN ? { Authorization: `Bearer ${HF_TOKEN}` } : {};

const fileData = (url: string) => ({ path: url, url, meta: { _type: "gradio.FileData" } });

const hfProvider: Provider = {
  label: "hf:idm-vton",
  layers: [
    { category: "top", kind: "tops" },
    { category: "outerwear", kind: "tops" },
  ],
  async apply(modelImageUrl, garmentUrl, step) {
    const start = await fetch(`${HF_SPACE}/call/tryon`, {
      method: "POST",
      headers: { ...hfHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({
        data: [
          { background: fileData(modelImageUrl), layers: [], composite: null },
          fileData(garmentUrl),
          step.subcategory ?? step.name ?? "clothing",
          true,  // automatisch maskeren
          false, // niet bijsnijden
          30,    // denoising steps
          42,    // seed
        ],
      }),
    });
    if (!start.ok) {
      console.error("hf start", start.status, await start.text());
      throw new HttpError(502, "De gratis pasdienst is nu niet bereikbaar, probeer het later opnieuw");
    }
    const { event_id } = await start.json() as { event_id: string };

    // Resultaat komt als server-sent events; wacht op 'complete' of 'error'.
    const stream = await fetch(`${HF_SPACE}/call/tryon/${event_id}`, { headers: hfHeaders });
    const text = await stream.text();
    const events = text.split("\n\n");
    for (const block of events) {
      const event = block.match(/^event: (\w+)/m)?.[1];
      const data = block.match(/^data: (.*)$/m)?.[1];
      if (event === "complete" && data) {
        const out = JSON.parse(data) as { url?: string }[];
        if (out[0]?.url) return out[0].url;
      }
      if (event === "error") {
        console.error("hf error", data);
        throw new HttpError(503, "De gratis pasdienst is druk of je GPU-quotum is op. Probeer het later opnieuw.");
      }
    }
    throw new HttpError(502, "Geen resultaat van de pasdienst ontvangen");
  },
  fetchResult: (url) => fetch(url, { headers: hfHeaders }),
};

// ---------------------------------------------------------------------------
// fal.ai FASHN (betaald)
// ---------------------------------------------------------------------------
const FAL_KEY = Deno.env.get("FAL_KEY");
const FAL_ENDPOINT = Deno.env.get("FAL_TRYON_ENDPOINT") ?? "fal-ai/fashn/tryon/v1.6";

const falProvider: Provider = {
  label: FAL_ENDPOINT,
  layers: [
    { category: "dress", kind: "one-pieces" },
    { category: "bottom", kind: "bottoms" },
    { category: "top", kind: "tops" },
    { category: "outerwear", kind: "tops" },
  ],
  async apply(modelImageUrl, garmentUrl, step) {
    if (!FAL_KEY) throw new HttpError(503, "FAL_KEY ontbreekt voor de fal-provider");
    const res = await fetch(`https://fal.run/${FAL_ENDPOINT}`, {
      method: "POST",
      headers: { Authorization: `Key ${FAL_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model_image: modelImageUrl,
        garment_image: garmentUrl,
        category: step.kind,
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
  },
  fetchResult: (url) => fetch(url),
};

const provider: Provider = PROVIDER === "fal" ? falProvider : hfProvider;

serve(async (req) => {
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
    .select("clothing_items ( image_path, category, subcategory, name )")
    .eq("outfit_id", outfitId);
  if (error) throw error;

  const garments = (links ?? [])
    .map((l) => l.clothing_items as unknown as Garment | null)
    .filter((g): g is Garment => Boolean(g));

  // Stukken zonder foto (bv. een winkelsuggestie zonder productfoto) kunnen niet gepast worden.
  const steps: Step[] = provider.layers.flatMap((layer) =>
    garments
      .filter((g) => g.category === layer.category && g.image_path)
      .map((g) => ({ ...g, image_path: g.image_path!, kind: layer.kind }))
  );
  if (steps.length === 0) {
    throw new HttpError(
      400,
      provider === hfProvider
        ? "De gratis pasmodus kan alleen bovenstukken en jassen passen; deze outfit heeft er geen."
        : "Deze outfit bevat geen kleding die gepast kan worden",
    );
  }

  const { data: tryon, error: insertError } = await supabase
    .from("tryon_results")
    .insert({ user_id: userId, outfit_id: outfitId, photo_path: photoPath, provider: provider.label })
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
      current = await provider.apply(current, await signed("wardrobe", step.image_path), step);
    }

    // Resultaat opslaan in eigen storage (provider-URL's verlopen).
    const img = await provider.fetchResult(current);
    if (!img.ok) throw new HttpError(502, "Kon resultaat niet ophalen");
    const contentType = img.headers.get("content-type")?.startsWith("image/png") ? "image/png" : "image/jpeg";
    const resultPath = `${userId}/tryon/${tryon.id}.${contentType === "image/png" ? "png" : "jpg"}`;
    const { error: uploadError } = await supabase.storage
      .from("photos")
      .upload(resultPath, await img.arrayBuffer(), { contentType, upsert: true });
    if (uploadError) throw uploadError;

    const { data: done, error: updateError } = await supabase
      .from("tryon_results")
      .update({ status: "done", result_path: resultPath })
      .eq("id", tryon.id)
      .select()
      .single();
    if (updateError) throw updateError;

    const skipped = garments.length - steps.length;
    const note = skipped === 0 ? undefined : provider === hfProvider
      ? "In de gratis modus worden alleen bovenstukken en jassen gepast."
      : "Schoenen en accessoires worden (nog) niet virtueel gepast.";

    const { data: url } = await supabase.storage.from("photos").createSignedUrl(resultPath, 3600);
    return { tryon: done, result_url: url?.signedUrl, skipped, note };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await supabase.from("tryon_results").update({ status: "failed", error: msg.slice(0, 500) }).eq("id", tryon.id);
    throw err;
  }
});
