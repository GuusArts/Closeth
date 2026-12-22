// Gratis outfitgenerator op basis van regels (geen AI nodig).
// Scoort combinaties op formaliteit, seizoen/warmte, kleurharmonie en variatie.

export type WardrobeItem = {
  id: string; name: string | null; category: string | null; subcategory: string | null;
  primary_color: string | null; colors: string[]; pattern: string | null; materials: string[];
  seasons: string[]; formality: string | null; warmth: number | null; style_tags: string[];
};

export type Suggestion = { name: string; items: WardrobeItem[]; occasion: string; reasoning: string };

const FORMALITY_ORDER = ["sport", "casual", "smart_casual", "business", "formal"];

const SEASON_FROM_LABEL: Record<string, string> = {
  lente: "spring", zomer: "summer", herfst: "autumn", winter: "winter",
  spring: "spring", summer: "summer", autumn: "autumn",
};

const OCCASION_FORMALITY: [RegExp, string][] = [
  [/sport|gym|hardlop/i, "sport"],
  [/bruiloft|gala|formeel/i, "formal"],
  [/werk|kantoor|zakelijk|sollicit/i, "business"],
  [/date|diner|feest|uit|borrel/i, "smart_casual"],
];

const NEUTRALS = /zwart|wit|grijs|beige|ecru|creme|crème|navy|donkerblauw|denim|camel|bruin|zand|taupe/i;

const WARMTH_TARGET: Record<string, number> = { summer: 1.5, spring: 2.5, autumn: 3.5, winter: 4.5 };

function formalityIndex(f: string | null): number {
  const i = FORMALITY_ORDER.indexOf(f ?? "casual");
  return i === -1 ? 1 : i;
}

function isNeutral(item: WardrobeItem): boolean {
  return NEUTRALS.test(item.primary_color ?? "");
}

function isPatterned(item: WardrobeItem): boolean {
  return Boolean(item.pattern && item.pattern !== "solid");
}

export function ruleBasedOutfits(
  wardrobe: WardrobeItem[],
  opts: {
    occasion?: string; season?: string; weather?: string; count: number; anchorId?: string;
    /** Oordeel van het pasmodel over een combinatie, 0-100; undefined als het die niet kan beoordelen. */
    fit?: (items: WardrobeItem[]) => number | undefined;
  },
): Suggestion[] {
  const season = opts.season ? SEASON_FROM_LABEL[opts.season.toLowerCase()] : undefined;
  const targetFormality = formalityIndex(
    OCCASION_FORMALITY.find(([re]) => re.test(opts.occasion ?? ""))?.[1] ?? "casual",
  );
  const targetWarmth = season ? WARMTH_TARGET[season] : 3;
  const coldOrWet = /regen|koud|wind|sneeuw|nat/i.test(opts.weather ?? "") ||
    season === "autumn" || season === "winter";

  const fitsSeason = (i: WardrobeItem) => !season || i.seasons.length === 0 || i.seasons.includes(season);
  const pool = wardrobe.filter(fitsSeason);
  const by = (cat: string) => pool.filter((i) => i.category === cat);

  const itemScore = (i: WardrobeItem) =>
    -Math.abs(formalityIndex(i.formality) - targetFormality) * 2 -
    Math.abs((i.warmth ?? 3) - targetWarmth) * 0.5;

  const pairScore = (a: WardrobeItem, b: WardrobeItem) => {
    let s = 0;
    if (isNeutral(a) || isNeutral(b)) s += 1.5; // neutraal + iets = veilig
    if (isPatterned(a) && isPatterned(b)) s -= 2; // twee prints botsen snel
    if (a.primary_color && a.primary_color === b.primary_color && !isNeutral(a)) s -= 0.5;
    return s;
  };

  // Het pasmodel weegt zwaarder dan de kleurregels; zonder oordeel blijft alleen de regel over.
  const fitScore = (items: WardrobeItem[]) => ((opts.fit?.(items) ?? 50) - 50) / 8;
  const total = (items: WardrobeItem[]) => {
    let s = fitScore(items);
    items.forEach((a, i) => {
      s += itemScore(a);
      for (const b of items.slice(i + 1)) s += pairScore(a, b) / items.length;
    });
    return s;
  };

  // Basiscombinaties: jurk, of bovenstuk + onderstuk.
  const bases: { items: WardrobeItem[]; score: number }[] = [];
  for (const d of by("dress")) bases.push({ items: [d], score: itemScore(d) });
  for (const t of by("top")) {
    for (const b of by("bottom")) {
      bases.push({ items: [t, b], score: total([t, b]) });
    }
  }

  const anchored = opts.anchorId
    ? bases.filter((b) => b.items.some((i) => i.id === opts.anchorId) ||
      ["shoes", "outerwear", "accessory"].includes(wardrobe.find((w) => w.id === opts.anchorId)?.category ?? ""))
    : bases;

  // Vergelijk hele outfits: de beste bases met elke combinatie van schoenen en jas.
  const anchorItem = opts.anchorId ? wardrobe.find((w) => w.id === opts.anchorId) : undefined;
  const choices = (cat: string, wanted: boolean): (WardrobeItem | undefined)[] => {
    if (anchorItem?.category === cat) return [anchorItem];
    // Jassen: ook een tussenjas mag mee; warmte telt al mee in itemScore.
    const from = cat === "outerwear" ? wardrobe.filter((i) => i.category === cat) : by(cat);
    const found = wanted ? from.sort((a, b) => itemScore(b) - itemScore(a)).slice(0, 6) : [];
    return found.length ? found : [undefined];
  };
  const shoes = choices("shoes", true), coats = choices("outerwear", coldOrWet);
  const candidates = anchored.sort((x, y) => y.score - x.score).slice(0, 14).flatMap((base) =>
    shoes.flatMap((shoe) =>
      coats.map((coat) => {
        const extra = [shoe, coat, anchorItem?.category === "accessory" ? anchorItem : undefined];
        const items = [...base.items, ...extra.filter((i): i is WardrobeItem => Boolean(i))];
        // Beetje willekeur zodat je niet steeds hetzelfde krijgt.
        return { base, items, score: total(items) + Math.random() };
      })
    )
  );

  // Steeds de beste nemen, maar liever met stukken die nog niet gebruikt zijn.
  const used = new Map<string, number>(), taken = new Set<(typeof bases)[number]>();
  const results: Suggestion[] = [];
  while (results.length < opts.count) {
    const left = candidates.filter((c) => !taken.has(c.base));
    if (left.length === 0) break;
    const worth = (c: (typeof candidates)[number]) =>
      c.score - c.items.reduce((n, i) => n + (i.id === opts.anchorId ? 0 : (used.get(i.id) ?? 0) * (c.base.items.includes(i) ? 2 : 0.7)), 0);
    const { base, items } = left.reduce((a, b) => (worth(b) > worth(a) ? b : a));
    taken.add(base);
    items.forEach((i) => used.set(i.id, (used.get(i.id) ?? 0) + 1));

    const main = base.items.map((i) => (i.name ?? i.subcategory ?? "stuk").replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())).join(" met ");
    results.push({
      name: main.charAt(0).toUpperCase() + main.slice(1),
      items,
      occasion: opts.occasion ?? "Dagelijks",
      reasoning: describe(items, season),
    });
  }
  return results;
}

function describe(items: WardrobeItem[], season?: string): string {
  const neutrals = items.filter(isNeutral).length;
  const parts = [
    neutrals >= 1 ? "Neutrale kleuren houden de combinatie rustig" : "Een kleurrijke combinatie",
    season ? `en de stukken passen bij het seizoen` : "",
  ].filter(Boolean);
  return `${parts.join(" ")}. (Samengesteld door de gratis regelgenerator.)`;
}
