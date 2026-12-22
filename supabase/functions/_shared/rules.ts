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
  const fitScore = (items: WardrobeItem[]) => ((opts.fit?.(items) ?? 50) - 50) / 12;

  const best = (items: WardrobeItem[], base: WardrobeItem[]) =>
    items
      .map((i) => ({ i, s: itemScore(i) + base.reduce((acc, b) => acc + pairScore(i, b), 0) + fitScore([...base, i]) }))
      .sort((x, y) => y.s - x.s)[0]?.i;

  // Basiscombinaties: jurk, of bovenstuk + onderstuk.
  const bases: { items: WardrobeItem[]; score: number }[] = [];
  for (const d of by("dress")) bases.push({ items: [d], score: itemScore(d) });
  for (const t of by("top")) {
    for (const b of by("bottom")) {
      bases.push({ items: [t, b], score: itemScore(t) + itemScore(b) + pairScore(t, b) + fitScore([t, b]) });
    }
  }

  const anchored = opts.anchorId
    ? bases.filter((b) => b.items.some((i) => i.id === opts.anchorId) ||
      ["shoes", "outerwear", "accessory"].includes(wardrobe.find((w) => w.id === opts.anchorId)?.category ?? ""))
    : bases;

  // Beetje willekeur zodat je niet steeds hetzelfde krijgt.
  const ranked = anchored
    .map((b) => ({ ...b, score: b.score + Math.random() * 1.5 }))
    .sort((x, y) => y.score - x.score);

  // Eerst combinaties zonder herhaling van stukken; levert dat er te weinig op
  // (kleine kast), dan aanvullen met combinaties die een stuk hergebruiken.
  const used = new Set<string>();
  const fresh: typeof ranked = [];
  const reuse: typeof ranked = [];
  for (const base of ranked) {
    if (base.items.some((i) => used.has(i.id))) {
      reuse.push(base);
    } else {
      fresh.push(base);
      base.items.forEach((i) => used.add(i.id));
    }
  }

  const results: Suggestion[] = [];
  for (const base of [...fresh, ...reuse].slice(0, opts.count)) {
    const items = [...base.items];

    const anchorItem = opts.anchorId ? wardrobe.find((w) => w.id === opts.anchorId) : undefined;
    const pickExtra = (cat: string) => {
      if (anchorItem?.category === cat) return anchorItem;
      return best(by(cat), items);
    };

    const shoes = pickExtra("shoes");
    if (shoes) items.push(shoes);
    if (coldOrWet || anchorItem?.category === "outerwear") {
      const coat = pickExtra("outerwear");
      if (coat) items.push(coat);
    }
    if (anchorItem?.category === "accessory") items.push(anchorItem);

    const main = base.items.map((i) => i.name ?? i.subcategory ?? "stuk").join(" met ");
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
