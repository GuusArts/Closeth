// Bedenkt wat je kast het beste aanvult.
// POST { occasion?: string, season?: string, count?: number }
// Antwoord: { ideas: [{ name, category, query, reasoning }] }
//
// Met AI (gratis Gemini/OpenRouter of Claude), anders met eenvoudige regels. Hier wordt niets
// gekocht, gezocht of bewaard: de app zoekt pas bij winkels (find-product) als je op een idee tikt.
import { z } from "../_shared/deps_ai.ts";
import { aiConfigured, generateStructured } from "../_shared/ai.ts";
import { HttpError, serve } from "../_shared/http.ts";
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

type Basic = {
  name: string; query: string; category: Idea["category"]; seasons: string[]; formality: string;
  /** Hoe je het noemt als je het nog niet hebt. */
  none: string;
  /** Dan heb je het al. */
  has: RegExp;
};
const ALL = ["spring", "summer", "autumn", "winter"], COLD = ["autumn", "winter"], MILD = ["spring", "autumn", "winter"];
const b = (name: string, query: string, category: Idea["category"], formality: string, seasons: string[], none: string, has: RegExp): Basic => ({ name, query, category, formality, seasons, none, has });
// Basisstukken die met bijna alles gaan. "has" kijkt naar soort, kleur en naam samen.
const BASICS: Basic[] = [
  b("Witte sneakers", "witte leren sneakers", "shoes", "casual", ALL, "witte sneakers", /(?=.*(sneaker|gymp|sportschoen))(?=.*(wit|cr[eè]me))/),
  b("Zwarte enkellaarsjes", "zwarte leren enkellaarsjes", "shoes", "smart_casual", COLD, "laarzen", /laars|laarzen|boots/),
  b("Bruine loafers", "bruine leren loafers", "shoes", "smart_casual", ["spring", "summer", "autumn"], "loafers of instappers", /loafer|instapper|mocassin|nette schoen/),
  b("Camel wollen jas", "camel wollen jas", "outerwear", "smart_casual", COLD, "lichte winterjas", /(?=.*(jas|mantel|coat))(?=.*(camel|beige|zand|cr[eè]me|lichtbruin))/),
  b("Donkerblauwe regenjas", "donkerblauwe regenjas", "outerwear", "casual", MILD, "regenjas", /regen|trench/),
  b("Spijkerjasje", "spijkerjas blauw", "outerwear", "casual", ["spring", "summer", "autumn"], "spijkerjasje", /(?=.*(jas|jack|vest))(?=.*(denim|spijker|jeans))/),
  b("Marineblauwe blazer", "marineblauwe blazer", "outerwear", "business", MILD, "blazer", /blazer|colbert/),
  b("Donkerblauwe jeans", "donkerblauwe straight jeans", "bottom", "casual", MILD, "jeans", /jeans|spijkerbroek|denim/),
  b("Zwarte pantalon", "zwarte pantalon", "bottom", "business", MILD, "nette zwarte broek", /(?=.*(pantalon|broek))(?=.*zwart)/),
  b("Beige chino", "beige chino", "bottom", "smart_casual", ["spring", "summer", "autumn"], "lichte broek", /(?=.*(broek|chino|pantalon))(?=.*(beige|zand|cr[eè]me|camel|kaki|wit))/),
  b("Wit overhemd", "wit katoenen overhemd", "top", "smart_casual", ALL, "wit overhemd", /(?=.*(overhemd|blouse|hemd))(?=.*wit)/),
  b("Grijze fijngebreide trui", "grijze merino trui", "top", "smart_casual", COLD, "grijze trui", /(?=.*(trui|sweater|pullover))(?=.*grijs)/),
  b("Wit T-shirt", "wit katoenen t-shirt", "top", "casual", ALL, "effen wit T-shirt", /(?=.*(t-shirt|shirt))(?=.*wit)/),
  b("Leren riem", "zwarte leren riem", "accessory", "smart_casual", ALL, "riem", /riem/),
  b("Wollen sjaal", "wollen sjaal", "accessory", "smart_casual", COLD, "sjaal", /sjaal/),
];
const LEVELS = ["sport", "casual", "smart_casual", "business", "formal"];
/** Waar een stuk mee samengaat, en hoe we dat noemen. */
const WITH: Record<string, [string[], string]> = {
  top: [["bottom"], "broeken en rokken"], bottom: [["top"], "bovenstukken"], shoes: [["bottom", "dress"], "broeken, rokken en jurken"],
  outerwear: [["top", "dress"], "bovenstukken en jurken"], accessory: [["top", "dress"], "bovenstukken en jurken"], dress: [["shoes"], "schoenen"],
};

/** Zonder AI: welke basis heb je nog niet, en met hoeveel van je eigen stukken gaat die samen? */
function ruleIdeas(wardrobe: Item[], count: number, season?: string): { name: string; category: string; search_query: string; reasoning: string }[] {
  const told = wardrobe.map((i) => ({ i, text: [i.subcategory, i.primary_color, i.name, ...i.materials].filter(Boolean).join(" ").toLowerCase() }));
  const ranked = BASICS
    .filter((x) => (!season || x.seasons.includes(season)) && !told.some(({ i, text }) => i.category === x.category && x.has.test(text)))
    .map((x) => {
      const [cats, called] = WITH[x.category], mates = wardrobe.filter((i) => cats.includes(i.category ?? ""));
      const goes = mates.filter((i) =>
        Math.abs(LEVELS.indexOf(i.formality ?? "casual") - LEVELS.indexOf(x.formality)) <= 1 && (!i.seasons.length || i.seasons.some((s) => x.seasons.includes(s)))
      ).length;
      const mine = wardrobe.filter((i) => i.category === x.category).length;
      const reasoning = `Je hebt nog geen ${x.none}.` + (goes >= 2 ? ` Gaat samen met ${goes === mates.length ? `al je ${goes}` : `${goes} van je ${mates.length}`} ${called}.` : "");
      return { x, reasoning, worth: (mates.length ? goes / mates.length : 0) * 2 - Math.min(mine, 8) * 0.18 - (x.category === "accessory" ? 0.9 : 0) };
    })
    .sort((p, q) => q.worth - p.worth);
  const per = new Map<string, number>();
  return ranked.filter(({ x }) => {
    const n = per.get(x.category) ?? 0;
    per.set(x.category, n + 1);
    return n < 2;
  }).slice(0, count).map(({ x, reasoning }) => ({ name: x.name, category: x.category, search_query: x.query, reasoning }));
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

  let ideas: { name: string; category: string; search_query: string; reasoning: string }[] = [];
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

  return { ideas: ideas.map((i) => ({ name: i.name, category: i.category, query: i.search_query, reasoning: i.reasoning })), idea_source: ideaSource };
});
