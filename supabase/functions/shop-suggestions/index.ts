// Zoekt online naar kledingstukken die je kast goed aanvullen.
// POST { occasion?: string, season?: string, count?: number }
//
// 1. Bepaalt welke stukken ontbreken of veel combinaties mogelijk maken:
//    met AI (gratis Gemini/OpenRouter of Claude), anders met eenvoudige regels.
// 2. Zoekt per idee een echt product (SerpApi Google Shopping, gratis plan).
// 3. Slaat elk product op als kledingstuk met owned = false, inclusief foto,
//    zodat je er outfits mee kunt maken en het virtueel kunt passen.
import { z } from "../_shared/deps.ts";
import { aiConfigured, generateStructured } from "../_shared/ai.ts";
import { HttpError, serve } from "../_shared/http.ts";
import { searchProduct, shoppingConfigured, shoppingSearchUrl } from "../_shared/shopping.ts";
import { logUsage, usageLast24h, userClient } from "../_shared/supabase.ts";
import { ClassificationSchema, normalizeClassification } from "../_shared/taxonomy.ts";

const DAILY_SHOP_LIMIT = Number(Deno.env.get("DAILY_SHOP_LIMIT") ?? "10");

const IdeaSchema = ClassificationSchema.omit({ is_clothing: true, brand: true }).extend({
  search_query: z.string().describe("Korte zoekopdracht voor een webwinkel, bv. 'camel wollen jas dames'"),
  reasoning: z.string().describe("1-2 zinnen in het Nederlands: waarom dit stuk de kast aanvult"),
});
const IdeasSchema = z.object({ suggestions: z.array(IdeaSchema) });
type Idea = z.infer<typeof IdeaSchema>;

const SYSTEM = `Je bent een persoonlijke stylist die een garderobe analyseert.
Stel kledingstukken voor die de gebruiker NIET heeft, maar die de kast het meest
aanvullen: ze moeten met veel bestaande stukken te combineren zijn, gaten vullen
(bv. geen geschikte jas of schoenen voor het seizoen) en passen bij de stijl en
kleuren die de gebruiker al draagt. Stel geen dubbele stukken voor van wat er al is.
De zoekopdracht moet concreet zijn (kleur, materiaal, type) zodat een webwinkel
het juiste product vindt.`;

type Item = {
  id: string; name: string | null; category: string | null; subcategory: string | null;
  primary_color: string | null; materials: string[]; seasons: string[];
  formality: string | null; warmth: number | null; style_tags: string[];
};

// Zonder AI: kijk welke categorieën het minst vertegenwoordigd zijn.
function ruleIdeas(wardrobe: Item[], count: number, season?: string): Idea[] {
  const base: Record<string, Idea> = {
    shoes: idea("Witte leren sneakers", "shoes", "sneakers", "wit", ["leer"], 2, "witte leren sneakers"),
    outerwear: idea("Camel wollen jas", "outerwear", "jas", "camel", ["wol"], 4, "camel wollen jas"),
    bottom: idea("Donkerblauwe rechte jeans", "bottom", "jeans", "donkerblauw", ["denim"], 3, "donkerblauwe straight jeans"),
    top: idea("Wit katoenen overhemd", "top", "overhemd", "wit", ["katoen"], 2, "wit katoenen overhemd"),
    accessory: idea("Zwarte leren riem", "accessory", "riem", "zwart", ["leer"], 3, "zwarte leren riem"),
    dress: idea("Zwarte midi-jurk", "dress", "jurk", "zwart", ["viscose"], 2, "zwarte midi jurk"),
  };
  const counts = (cat: string) => wardrobe.filter((i) => i.category === cat).length;
  return Object.keys(base)
    .sort((a, b) => counts(a) - counts(b))
    .slice(0, count)
    .map((cat) => ({ ...base[cat], seasons: season ? [season as Idea["seasons"][number]] : base[cat].seasons }));

  function idea(name: string, category: Idea["category"], subcategory: string, color: string,
    materials: string[], warmth: number, q: string): Idea {
    return {
      name, category, subcategory, primary_color: color, colors: [color], pattern: "solid", materials,
      seasons: ["spring", "autumn", "winter"], formality: "casual", warmth, style_tags: ["basis"],
      search_query: q, reasoning: "Een veelzijdige basis die met veel stukken uit je kast te combineren is.",
    };
  }
}

const SEASON_FROM_LABEL: Record<string, string> = { lente: "spring", zomer: "summer", herfst: "autumn", winter: "winter" };

serve(async (req) => {
  const body = await req.json().catch(() => ({}));
  const occasion = typeof body.occasion === "string" ? body.occasion.slice(0, 200) : undefined;
  const seasonLabel = typeof body.season === "string" ? body.season.slice(0, 50) : undefined;
  const season = seasonLabel ? SEASON_FROM_LABEL[seasonLabel.toLowerCase()] ?? seasonLabel.toLowerCase() : undefined;
  const count = Math.min(6, Math.max(1, Number(body.count) || 4));

  const { supabase, userId } = await userClient(req);

  if ((await usageLast24h(supabase, "shop")) >= DAILY_SHOP_LIMIT) {
    throw new HttpError(429, "Daglimiet voor winkelsuggesties bereikt");
  }

  const { data: items, error } = await supabase
    .from("clothing_items")
    .select("id, name, category, subcategory, primary_color, materials, seasons, formality, warmth, style_tags")
    .eq("owned", true)
    .not("category", "is", null)
    .limit(400);
  if (error) throw error;
  const wardrobe = (items ?? []) as Item[];

  // 1. Ideeën bedenken
  let ideas: Idea[] = [];
  let ideaSource = "rules";
  if (aiConfigured() && wardrobe.length > 0) {
    const lines = wardrobe.map((i) =>
      [i.category, i.subcategory, i.name, i.primary_color, i.materials.join("/"), i.seasons.join("/"), i.formality]
        .filter(Boolean).join(" | ")
    );
    try {
      const ai = await generateStructured({
        system: `${SYSTEM}\n\nHuidige kast:\n${lines.join("\n")}`,
        prompt: [
          `Stel ${count} verschillende aanvullende kledingstukken voor.`,
          occasion && `Gelegenheid: ${occasion}.`,
          seasonLabel && `Seizoen: ${seasonLabel}.`,
        ].filter(Boolean).join("\n"),
        schema: IdeasSchema,
        normalize: (raw) => {
          const obj = Array.isArray(raw) ? { suggestions: raw } : raw as { suggestions?: unknown[] };
          return { suggestions: (obj?.suggestions ?? []).map((s) => normalizeClassification(s)) };
        },
        effort: "medium",
        maxTokens: 6000,
      });
      ideas = ai.data.suggestions.slice(0, count);
      ideaSource = ai.provider;
    } catch (err) {
      console.error("AI-winkelideeën mislukt, terugval op regels:", err instanceof Error ? err.message : err);
    }
  }
  if (ideas.length === 0) ideas = ruleIdeas(wardrobe, count, season);
  await logUsage(supabase, userId, "shop");

  // Oude, ongebruikte suggesties opruimen (niet in een outfit), inclusief foto's.
  const { data: old } = await supabase
    .from("clothing_items")
    .select("id, image_path, outfit_items ( outfit_id )")
    .eq("owned", false);
  const stale = (old ?? []).filter((o) => !(o.outfit_items as unknown[] | null)?.length);
  if (stale.length) {
    const paths = stale.map((s) => s.image_path).filter((p): p is string => Boolean(p));
    if (paths.length) await supabase.storage.from("wardrobe").remove(paths);
    await supabase.from("clothing_items").delete().in("id", stale.map((s) => s.id));
  }

  // 2 + 3. Producten zoeken en opslaan
  const saved = [];
  for (const idea of ideas) {
    const product = await searchProduct(idea.search_query).catch(() => undefined);

    let imagePath: string | null = null;
    if (product?.imageUrl) {
      try {
        const img = await fetch(product.imageUrl);
        const type = img.headers.get("content-type") ?? "";
        if (img.ok && type.startsWith("image/")) {
          const ext = type.includes("png") ? "png" : type.includes("webp") ? "webp" : "jpg";
          imagePath = `${userId}/shop/${crypto.randomUUID()}.${ext}`;
          const { error: upErr } = await supabase.storage
            .from("wardrobe")
            .upload(imagePath, await img.arrayBuffer(), { contentType: type.split(";")[0] });
          if (upErr) imagePath = null;
        }
      } catch {
        imagePath = null;
      }
    }

    const { search_query, reasoning, ...fields } = idea;
    const { data: row, error: insErr } = await supabase
      .from("clothing_items")
      .insert({
        user_id: userId,
        ...fields,
        warmth: Math.min(5, Math.max(1, Math.round(fields.warmth))),
        owned: false,
        image_path: imagePath,
        shop_title: product?.title ?? null,
        shop_url: product?.url ?? shoppingSearchUrl(search_query),
        shop_source: product?.source ?? null,
        price: product?.price ?? null,
        currency: product?.currency ?? null,
        reasoning,
        ai_status: "done",
      })
      .select()
      .single();
    if (insErr) throw insErr;
    saved.push(row);
  }

  return {
    items: saved,
    idea_source: ideaSource,
    shopping: shoppingConfigured ? "serpapi" : "links",
  };
});
