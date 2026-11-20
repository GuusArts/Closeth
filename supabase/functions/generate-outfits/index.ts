// Genereert outfits uit de kledingkast van de gebruiker.
// POST { occasion?: string, season?: string, weather?: string, count?: number, anchor_item_id?: string }
import { betaZodOutputFormat, z } from "../_shared/deps.ts";
import { anthropic, assertNotRefused, CLAUDE_MODEL, claudeConfigured, fallbackOptions } from "../_shared/claude.ts";
import { ruleBasedOutfits, type Suggestion, type WardrobeItem } from "../_shared/rules.ts";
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
- Optioneel één 'outerwear' en maximaal twee 'accessory'.
- Gebruik elk kledingstuk hooguit één keer per outfit.
- Houd rekening met seizoen, warmte (1-5), formaliteit en kleurharmonie.
- Varieer tussen outfits; herhaal niet steeds dezelfde stukken.`;

type Item = WardrobeItem;

function isComplete(categories: string[]): boolean {
  const count = (c: string) => categories.filter((x) => x === c).length;
  const dress = count("dress");
  const top = count("top");
  const bottom = count("bottom");
  if (count("shoes") > 1 || count("outerwear") > 1 || count("accessory") > 2) return false;
  return (dress === 1 && top === 0 && bottom === 0) || (dress === 0 && top === 1 && bottom === 1);
}

serve(async (req) => {
  const body = await req.json().catch(() => ({}));
  const occasion = typeof body.occasion === "string" ? body.occasion.slice(0, 200) : undefined;
  const season = typeof body.season === "string" ? body.season.slice(0, 50) : undefined;
  const weather = typeof body.weather === "string" ? body.weather.slice(0, 200) : undefined;
  const count = Math.min(5, Math.max(1, Number(body.count) || 3));
  const anchorId = typeof body.anchor_item_id === "string" ? body.anchor_item_id : undefined;

  const { supabase, userId } = await userClient(req);

  if ((await usageLast24h(supabase, "generate")) >= DAILY_GENERATE_LIMIT) {
    throw new HttpError(429, "Daglimiet voor outfit-generatie bereikt");
  }

  const { data: items, error } = await supabase
    .from("clothing_items")
    .select("id, name, category, subcategory, primary_color, colors, pattern, materials, seasons, formality, warmth, style_tags")
    .not("category", "is", null)
    .order("times_worn", { ascending: true })
    .limit(MAX_ITEMS_IN_PROMPT);
  if (error) throw error;

  const wardrobe = (items ?? []) as Item[];
  const cats = new Set(wardrobe.map((i) => i.category));
  if (!cats.has("dress") && !(cats.has("top") && cats.has("bottom"))) {
    throw new HttpError(400, "Voeg minstens een bovenstuk en een broek/rok (of een jurk) toe.");
  }

  const suggestions: Suggestion[] = claudeConfigured
    ? await claudeOutfits(supabase, userId, wardrobe, { occasion, season, weather, count, anchorId })
    : ruleBasedOutfits(wardrobe, { occasion, season, weather, count, anchorId });

  const saved = [];
  for (const outfit of suggestions.slice(0, count)) {
    const chosen = outfit.items;
    if (!isComplete(chosen.map((c) => c.category ?? ""))) continue;
    if (anchorId && !chosen.some((c) => c.id === anchorId)) continue;

    const { data: row, error: insertError } = await supabase
      .from("outfits")
      .insert({
        user_id: userId,
        name: outfit.name,
        source: "ai",
        occasion: outfit.occasion,
        season: season ?? null,
        reasoning: outfit.reasoning,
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

  if (saved.length === 0) throw new HttpError(502, "De AI kwam niet met geldige outfits, probeer het opnieuw.");
  return { outfits: saved };
});

async function claudeOutfits(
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
  ].filter(Boolean).join("\n");

  const message = await anthropic().beta.messages.parse({
    model: CLAUDE_MODEL,
    max_tokens: 8000,
    ...fallbackOptions(),
    output_config: { effort: "medium", format: betaZodOutputFormat(OutfitsSchema) },
    system: [
      { type: "text", text: SYSTEM },
      // Kledingkast als apart blok met cache-breakpoint: herhaalde verzoeken van
      // dezelfde gebruiker lezen dit uit de cache (goedkoper en sneller).
      { type: "text", text: `Kledingkast:\n${lines.join("\n")}`, cache_control: { type: "ephemeral" } },
    ],
    messages: [{ role: "user", content: request }],
  });

  assertNotRefused(message);
  const parsed = message.parsed_output;
  if (!parsed) throw new HttpError(502, "Kon AI-antwoord niet lezen");
  await logUsage(supabase, userId, "generate", message.usage);

  return parsed.outfits.map((o) => ({
    name: o.name,
    occasion: o.occasion,
    reasoning: o.reasoning,
    items: [...new Set(o.item_refs)]
      .map((ref) => refToItem.get(ref.trim()))
      .filter((x): x is Item => Boolean(x)),
  }));

}
