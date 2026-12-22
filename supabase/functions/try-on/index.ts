// Virtueel passen: zet de kledingstukken van een outfit op een foto van de gebruiker.
// POST { outfit_id: string, photo_path?: string }
//
// Providers (secret TRYON_PROVIDER):
//  - "hf"  (standaard, gratis): de publieke FASHN VTON 1.5 Space op Hugging Face
//          (Apache 2.0). Past bovenstukken, jassen, broeken, rokken en jurken.
//          Zonder HF_TOKEN (gratis HF-account) is het GPU-tegoed heel klein.
//          Is het op, dan neemt de IDM-VTON Space bovenstukken en jassen over;
//          die is alleen voor niet-commercieel gebruik (CC BY-NC-SA).
//  - "fal" (betaald, ~$0.075 per stuk): FASHN v1.6 via fal.ai. Vereist FAL_KEY.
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
const FASHN_SPACE = Deno.env.get("HF_FASHN_URL") ?? "https://fashn-ai-fashn-vton-1-5.hf.space";
const IDM_SPACE = Deno.env.get("HF_SPACE_URL") ?? "https://yisol-idm-vton.hf.space";
const HF_TOKEN = Deno.env.get("HF_TOKEN");
const hfHeaders: Record<string, string> = HF_TOKEN ? { Authorization: `Bearer ${HF_TOKEN}` } : {};

const fileData = (url: string) => ({ path: url, url, meta: { _type: "gradio.FileData" } });
const busy = () =>
  new HttpError(
    503,
    HF_TOKEN
      ? "Je gratis pastegoed bij Hugging Face is voor nu op. Probeer het later opnieuw."
      : "Het gratis pastegoed is op. Met een gratis Hugging Face-token (HF_TOKEN) krijg je meer; zie de README.",
  );

/** Leest een stroom server-sent events tot 'done' een antwoord geeft. */
async function readEvents<T>(res: Response, done: (block: string) => T | undefined): Promise<T> {
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  try {
    while (true) {
      const { value, done: end } = await reader.read();
      buffer += value ?? "";
      const blocks = buffer.split("\n\n");
      buffer = end ? "" : blocks.pop()!;
      for (const block of blocks) {
        const out = done(block);
        if (out !== undefined) return out;
      }
      if (end) throw new HttpError(502, "Geen resultaat van de pasdienst ontvangen");
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

/** FASHN VTON 1.5. Via de wachtrij van de website, want alleen die vertelt waarom iets mislukt. */
let fashnFn: number | undefined;
async function fashn(modelImageUrl: string, garmentUrl: string, step: Step): Promise<string> {
  const headers = { ...hfHeaders, "Content-Type": "application/json" };
  if (fashnFn === undefined) {
    const config = await fetch(`${FASHN_SPACE}/config`, { headers: hfHeaders });
    if (!config.ok) throw new HttpError(502, "De gratis pasdienst is nu niet bereikbaar, probeer het later opnieuw");
    const { dependencies } = await config.json() as { dependencies: { id: number; api_name: string }[] };
    fashnFn = dependencies.find((d) => d.api_name === "try_on")?.id;
    if (fashnFn === undefined) throw new HttpError(502, "De gratis pasdienst is veranderd en werkt nu niet");
  }
  const session = crypto.randomUUID().slice(0, 12);
  const join = await fetch(`${FASHN_SPACE}/gradio_api/queue/join`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      // persoon, kledingstuk, soort, soort foto, stappen, sturing, seed, zonder masker
      data: [fileData(modelImageUrl), fileData(garmentUrl), step.kind, "flat-lay", 30, 1.5, 42, true],
      fn_index: fashnFn,
      session_hash: session,
    }),
  });
  if (!join.ok) {
    console.error("fashn start", join.status, (await join.text()).slice(0, 300));
    throw new HttpError(502, "De gratis pasdienst is nu niet bereikbaar, probeer het later opnieuw");
  }
  await join.body?.cancel();
  const stream = await fetch(`${FASHN_SPACE}/gradio_api/queue/data?session_hash=${session}`, { headers: hfHeaders });
  if (!stream.ok) throw new HttpError(502, "De gratis pasdienst is nu niet bereikbaar, probeer het later opnieuw");
  return await readEvents(stream, (block) => {
    const line = block.split("\n").find((l) => l.startsWith("data:"));
    if (!line) return undefined;
    const e = JSON.parse(line.slice(5)) as {
      msg: string; success?: boolean; title?: string; output?: { error?: string | null; data?: { url?: string }[] };
    };
    if (e.msg !== "process_completed") return undefined;
    const url = e.output?.data?.[0]?.url;
    if (e.success && url) return url;
    console.error("fashn fout", e.title, e.output?.error);
    throw /quota|exceeded/i.test(`${e.title} ${e.output?.error}`) ? busy() : new HttpError(502, "Virtueel passen is mislukt bij de pasdienst");
  });
}

/** IDM-VTON: ouder en alleen bovenlichaam, maar vaak nog beschikbaar als FASHN op is. */
async function idm(modelImageUrl: string, garmentUrl: string, step: Step): Promise<string> {
  const start = await fetch(`${IDM_SPACE}/call/tryon`, {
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
    console.error("idm start", start.status, (await start.text()).slice(0, 300));
    throw new HttpError(502, "De gratis pasdienst is nu niet bereikbaar, probeer het later opnieuw");
  }
  const { event_id } = await start.json() as { event_id: string };
  const stream = await fetch(`${IDM_SPACE}/call/tryon/${event_id}`, { headers: hfHeaders });
  return await readEvents(stream, (block) => {
    const event = block.match(/^event: (\w+)/m)?.[1];
    const data = block.match(/^data: (.*)$/m)?.[1];
    if (event === "error") {
      console.error("idm fout", data);
      throw busy();
    }
    return event === "complete" && data ? (JSON.parse(data) as { url?: string }[])[0]?.url : undefined;
  });
}

const hfProvider: Provider = {
  label: "hf:fashn-1.5",
  // Eerst onder, dan boven: een trui valt zo netjes over de broek.
  layers: [
    { category: "dress", kind: "one-pieces" },
    { category: "bottom", kind: "bottoms" },
    { category: "top", kind: "tops" },
    { category: "outerwear", kind: "tops" },
  ],
  async apply(modelImageUrl, garmentUrl, step) {
    try {
      return await fashn(modelImageUrl, garmentUrl, step);
    } catch (err) {
      if (step.kind !== "tops") throw err;
      console.error("fashn lukte niet, verder met idm-vton");
      return await idm(modelImageUrl, garmentUrl, step);
    }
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
    throw new HttpError(400, "Deze outfit bevat geen kleding die gepast kan worden");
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
    const failed: string[] = [];
    let problem: unknown;
    for (const step of steps) {
      try {
        current = await provider.apply(current, await signed("wardrobe", step.image_path), step);
      } catch (err) {
        // Is het tegoed halverwege op, laat dan zien wat wel gelukt is.
        problem = err;
        failed.push((step.name ?? step.subcategory ?? "een stuk").toLowerCase());
      }
    }
    if (failed.length === steps.length) throw problem;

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
    const note = [
      failed.length > 0 && `Niet gelukt: ${failed.join(", ")}. ${problem instanceof HttpError ? problem.message : "Probeer het later opnieuw."}`,
      skipped > 0 && "Schoenen en accessoires worden niet virtueel gepast.",
    ].filter(Boolean).join(" ") || undefined;

    const { data: url } = await supabase.storage.from("photos").createSignedUrl(resultPath, 3600);
    return { tryon: done, result_url: url?.signedUrl, skipped, note };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await supabase.from("tryon_results").update({ status: "failed", error: msg.slice(0, 500) }).eq("id", tryon.id);
    throw err;
  }
});
