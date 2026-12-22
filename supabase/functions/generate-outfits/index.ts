// Genereert outfits uit de kledingkast van de gebruiker.
// POST { occasion?: string, season?: string, weather?: string, temperature?: number, today?: string, count?: number, anchor_item_id?: string }
import { loadTaste } from "../_shared/taste.ts";
import { z } from "../_shared/deps.ts";
import { aiConfigured, generateStructured } from "../_shared/ai.ts";
import { ruleBasedOutfits, type Suggestion, type WardrobeItem } from "../_shared/rules.ts";
import { feedback, type FeedbackItem } from "../_shared/fit/feedback.ts";
import { canRate, rate } from "../_shared/fit/score.ts";
import { HttpError, serve } from "../_shared/http.ts";
import { logUsage, usageLast24h, userClient } from "../_shared/supabase.ts";
import type { SupabaseClient } from "../_shared/deps.ts";

const DAILY_GENERATE_LIMIT = Number(Deno.env.get("DAILY_GENERATE_LIMIT") ?? "30");
const MAX_ITEMS_IN_PROMPT = 400;

const OutfitsSchema = z.object({
  outfits: z.array(z.object({
    name: z.string().describe("Korte, pakkende Nederlandse naam voor de outfit"),
    item_refs: z.array(z.string()).describe("Referenties (bv. 'i3') van de gekozen kledingstukken"),
    occasion: z.string().describe("Gelegenheid in het Nederlands"),
    reasoning: z.string().describe("1-2 zinnen in het Nederlands waarom deze combinatie werkt"),
  })),
});

const SYSTEM = `Je bent een persoonlijke stylist. Je stelt outfits samen uitsluitend uit de
kledingstukken die de gebruiker bezit; verzin nooit stukken die niet in de lijst staan.

Regels voor een complete outfit:
- Precies één 'dress', óf één 'top' plus één 'bottom'.
- Bij voorkeur één paar 'shoes' als die beschikbaar zijn.
- Optioneel één 'outerwear' en maximaal drie 'accessory'.
- Een tweede 'top' mag alleen als laag eroverheen (bv. een vest over een T-shirt), ook over een jurk.
- Gebruik elk kledingstuk hooguit één keer per outfit.
- Houd rekening met seizoen, warmte (1-5), formaliteit en kleurharmonie.
- Varieer tussen outfits; herhaal niet steeds dezelfde stukken.`;

type Item = WardrobeItem & FeedbackItem;

function isComplete(categories: string[]): boolean {
  const count = (c: string) => categories.filter((x) => x === c).length;
  const dress = count("dress");
  const top = count("top");
  const bottom = count("bottom");
  if (count("shoes") > 1 || count("outerwear") > 1 || count("accessory") > 3) return false;
  return (dress === 1 && top <= 1 && bottom === 0) || (dress === 0 && (top === 1 || top === 2) && bottom === 1);
}

serve(async (req) => {
  const body = await req.json().catch(() => ({}));
  const occasion = typeof body.occasion === "string" ? body.occasion.slice(0, 200) : undefined;
  const season = typeof body.season === "string" ? body.season.slice(0, 50) : undefined;
  const weather = typeof body.weather === "string" ? body.weather.slice(0, 200) : undefined;
  const temperature = typeof body.temperature === "number" && Math.abs(body.temperature) < 60 ? body.temperature : undefined;
  const today = typeof body.today === "string" && /^\d{4}-\d\d-\d\d$/.test(body.today) ? body.today : new Date().toISOString().slice(0, 10);
  const count = Math.min(5, Math.max(1, Number(body.count) || 3));
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const anchorId = typeof body.anchor_item_id === "string" && UUID.test(body.anchor_item_id)
    ? body.anchor_item_id
    : undefined;

  const { supabase, userId } = await userClient(req);

  if ((await usageLast24h(supabase, "generate")) >= DAILY_GENERATE_LIMIT) {
    throw new HttpError(429, "Daglimiet voor outfit-generatie bereikt");
  }

  const { data: items, error } = await supabase
    .from("clothing_items")
    .select("id, name, category, subcategory, primary_color, colors, pattern, materials, seasons, formality, warmth, style_tags, owned, fit_vector, fit_version, last_worn")
    .not("category", "is", null)
    // Alleen eigen kleding, plus het gekozen (winkel)stuk waar outfits omheen moeten.
    .or(anchorId ? `owned.eq.true,id.eq.${anchorId}` : "owned.eq.true")
    .order("times_worn", { ascending: true })
    .limit(MAX_ITEMS_IN_PROMPT);
  if (error) throw error;

  const wardrobe = (items ?? []) as Item[];
  const cats = new Set(wardrobe.map((i) => i.category));
  if (!cats.has("dress") && !(cats.has("top") && cats.has("bottom"))) {
    throw new HttpError(400, "Voeg minstens een bovenstuk en een broek/rok (of een jurk) toe.");
  }

  // Pasmodel: beoordeelt een combinatie als minstens twee stukken een bruikbare foto hebben.
  const fit = (list: WardrobeItem[]) => {
    const known = (list as Item[]).filter(canRate);
    return known.length >= 2 ? rate(known).score : undefined;
  };
  const liking = await loadTaste(supabase);
  const ids = (list: WardrobeItem[]) => list.map((i) => i.id);
  const taste = (list: WardrobeItem[]) => (liking.forbidden(ids(list)) ? undefined : liking.score(ids(list)));
  const opts = { occasion, season, weather, temperature, today, count, anchorId, fit, taste };
  const valid = (list: Suggestion[]) =>
    list.filter((o) =>
      isComplete(o.items.map((c) => c.category ?? "")) &&
      !liking.forbidden(ids(o.items)) &&
      (!anchorId || o.items.some((c) => c.id === anchorId))
    );

  // Eerst AI (gratis Gemini/OpenRouter of Claude); lukt dat niet, dan de gratis regelgenerator.
  let suggestions: Suggestion[] = [];
  let source = "rules";
  if (aiConfigured()) {
    try {
      suggestions = valid(await aiOutfits(supabase, userId, wardrobe, opts));
      source = "ai";
    } catch (err) {
      console.error("AI-outfits mislukt, terugval op regels:", err instanceof Error ? err.message : err);
    }
  }
  if (suggestions.length === 0) {
    suggestions = valid(ruleBasedOutfits(wardrobe, opts));
    source = "rules";
  }

  // Best passende outfits eerst.
  suggestions = suggestions.slice(0, count)
    .map((o) => ({ o, s: (fit(o.items) ?? 40) + liking.score(ids(o.items)) * 4 })).sort((a, b) => b.s - a.s).map((x) => x.o);

  const saved = [];
  for (const outfit of suggestions) {
    const chosen = outfit.items;
    const known = (chosen as Item[]).filter(canRate);
    const judged = known.length >= 2 ? feedback(known) : undefined;

    const { data: row, error: insertError } = await supabase
      .from("outfits")
      .insert({
        user_id: userId,
        name: outfit.name,
        source: "ai",
        occasion: outfit.occasion,
        season: season ?? null,
        // Regels kunnen niet uitleggen waarom iets past; het pasmodel wel.
        reasoning: source === "ai" ? outfit.reasoning : judged?.good.join(" ") || outfit.reasoning,
        score: judged?.score ?? null,
      })
      .select()
      .single();
    if (insertError) throw insertError;

    const { error: linkError } = await supabase.from("outfit_items").insert(
      chosen.map((c, position) => ({ outfit_id: row.id, item_id: c.id, user_id: userId, position })),
    );
    if (linkError) throw linkError;

    saved.push({ ...row, item_ids: chosen.map((c) => c.id) });
  }

  if (saved.length === 0) throw new HttpError(422, "Er konden geen complete outfits gemaakt worden. Voeg meer stukken toe of kies een ander seizoen.");
  return { outfits: saved, source };
});

async function aiOutfits(
  supabase: SupabaseClient,
  userId: string,
  wardrobe: Item[],
  opts: { occasion?: string; season?: string; weather?: string; count: number; anchorId?: string },
): Promise<Suggestion[]> {
  const { occasion, season, weather, count, anchorId } = opts;
  // Korte referenties i.p.v. UUID's: minder tokens en geen verhaspelde ID's.
  const refToItem = new Map<string, Item>();
  const lines = wardrobe.map((item, idx) => {
    const ref = `i${idx + 1}`;
    refToItem.set(ref, item);
    return [
      ref, item.category, item.subcategory, item.name, `kleur:${item.primary_color ?? "?"}`,
      item.colors.length ? `kleuren:${item.colors.join("/")}` : "", item.pattern ?? "",
      item.materials.length ? `materiaal:${item.materials.join("/")}` : "",
      `seizoen:${item.seasons.join("/") || "?"}`, `formeel:${item.formality ?? "?"}`,
      `warmte:${item.warmth ?? "?"}`, item.style_tags.length ? `stijl:${item.style_tags.join("/")}` : "",
    ].filter(Boolean).join(" | ");
  });

  const anchorRef = anchorId
    ? [...refToItem.entries()].find(([, it]) => it.id === anchorId)?.[0]
    : undefined;

  const request = [
    `Stel ${count} verschillende outfits samen.`,
    occasion && `Gelegenheid: ${occasion}.`,
    season && `Seizoen: ${season}.`,
    weather && `Weer: ${weather}.`,
    anchorRef && `Elke outfit moet ${anchorRef} bevatten.`,
    "Gebruik in item_refs alleen referenties zoals 'i3' uit de kledingkast.",
  ].filter(Boolean).join("\n");

  const ai = await generateStructured({
    system: `${SYSTEM}\n\nKledingkast:\n${lines.join("\n")}`,
    prompt: request,
    schema: OutfitsSchema,
    normalize: (raw) => {
      // Sommige modellen geven een kale lijst of item_ids i.p.v. item_refs.
      const obj = Array.isArray(raw) ? { outfits: raw } : raw as { outfits?: Record<string, unknown>[] };
      for (const o of obj?.outfits ?? []) {
        if (!o.item_refs && Array.isArray(o.item_ids)) o.item_refs = o.item_ids;
        if (Array.isArray(o.item_refs)) o.item_refs = o.item_refs.map((r: unknown) => String(r).trim().toLowerCase());
        o.occasion ??= occasion ?? "Dagelijks";
        o.reasoning ??= "";
      }
      return obj;
    },
    effort: "medium",
    maxTokens: 8000,
  });
  await logUsage(supabase, userId, "generate", ai.usage);

  return ai.data.outfits.map((o) => ({
    name: o.name,
    occasion: o.occasion,
    reasoning: o.reasoning,
    items: [...new Set(o.item_refs)]
      .map((ref) => refToItem.get(ref.trim()))
      .filter((x): x is Item => Boolean(x)),
  }));
}
