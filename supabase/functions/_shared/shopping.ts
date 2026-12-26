// Echte producten zoeken bij online winkels.
//
// Met SERPAPI_KEY (gratis plan: 250 zoekopdrachten per maand) via Google
// Shopping: titel, prijs, winkel, productfoto en link. Zonder sleutel krijg je
// alleen een zoeklink; de app opent die dan in zijn eigen winkelscherm.

const SERPAPI_KEY = Deno.env.get("SERPAPI_KEY");
const COUNTRY = (Deno.env.get("SHOP_COUNTRY") ?? "nl").toLowerCase();
const LANGUAGE = (Deno.env.get("SHOP_LANGUAGE") ?? "nl").toLowerCase();

export const shoppingConfigured = Boolean(SERPAPI_KEY);

export interface Product {
  title: string;
  price?: number;
  currency?: string;
  source?: string;
  url: string;
  imageUrl?: string;
}

/** Een foto die op jouw stuk lijkt, met waar hij vandaan komt. */
export interface Match {
  title: string;
  source?: string;
  url: string;
  imageUrl: string;
  /** Klein, om snel te laten zien. */
  thumbUrl: string;
}

interface LensResult { title?: string; link?: string; source?: string; thumbnail?: string; image?: string; image_width?: number; image_height?: number }

/** Uit het antwoord van Google Lens: alleen wat een bruikbare, grote foto heeft, en elke foto maar een keer. */
export function readMatches(results: LensResult[] | undefined, max: number): Match[] {
  const seen = new Set<string>(), out: Match[] = [];
  for (const r of results ?? []) {
    const imageUrl = r.image ?? r.thumbnail;
    if (!r.link || !imageUrl?.startsWith("https:") || seen.has(imageUrl)) continue;
    if (r.image && Math.min(r.image_width ?? 999, r.image_height ?? 999) < 300) continue;
    seen.add(imageUrl);
    out.push({ title: r.title ?? "", source: r.source, url: r.link, imageUrl, thumbUrl: r.thumbnail?.startsWith("https:") ? r.thumbnail : imageUrl });
    if (out.length === max) break;
  }
  return out;
}

/** Zoekt met een foto in plaats van woorden (Google Lens). image: een adres waar de foto even te zien is. */
export async function searchByPhoto(image: string, max = 18): Promise<Match[]> {
  if (!SERPAPI_KEY) return [];
  const params = new URLSearchParams({ engine: "google_lens", type: "visual_matches", url: image, country: COUNTRY, hl: LANGUAGE, api_key: SERPAPI_KEY });
  const res = await fetch(`https://serpapi.com/search.json?${params}`);
  if (!res.ok) {
    console.error("serpapi lens", res.status, (await res.text()).slice(0, 200));
    return [];
  }
  return readMatches(((await res.json()) as { visual_matches?: LensResult[] }).visual_matches, max);
}

/** Gewoon zoeken: daar vind je een code of streepjescode eerder dan bij Google Shopping. */
export const webSearchUrl = (query: string) => `https://www.google.com/search?hl=${LANGUAGE}&gl=${COUNTRY}&q=${encodeURIComponent(query)}`;

export function shoppingSearchUrl(query: string): string {
  return `https://www.google.com/search?tbm=shop&hl=${LANGUAGE}&gl=${COUNTRY}&q=${encodeURIComponent(query)}`;
}

function currencyOf(price?: string): string | undefined {
  if (!price) return undefined;
  if (price.includes("€")) return "EUR";
  if (price.includes("£")) return "GBP";
  if (price.includes("$")) return "USD";
  return undefined;
}

/** Zoekt producten met een foto, in de volgorde van de winkelzoeker. Leeg als er geen sleutel is of niets gevonden wordt. */
export async function searchProducts(query: string, max = 10): Promise<Product[]> {
  if (!SERPAPI_KEY) return [];
  const params = new URLSearchParams({
    engine: "google_shopping",
    q: query,
    gl: COUNTRY,
    hl: LANGUAGE,
    num: String(max),
    api_key: SERPAPI_KEY,
  });
  const res = await fetch(`https://serpapi.com/search.json?${params}`);
  if (!res.ok) {
    console.error("serpapi", res.status, (await res.text()).slice(0, 200));
    return [];
  }
  const out = await res.json() as {
    shopping_results?: {
      title?: string; price?: string; extracted_price?: number; source?: string;
      link?: string; product_link?: string; thumbnail?: string; serpapi_thumbnail?: string;
    }[];
  };
  return (out.shopping_results ?? [])
    .filter((r) => r.title && (r.thumbnail || r.serpapi_thumbnail))
    .slice(0, max)
    .map((r) => ({
      title: r.title!,
      price: r.extracted_price,
      currency: currencyOf(r.price),
      source: r.source,
      url: r.link ?? r.product_link ?? shoppingSearchUrl(query),
      imageUrl: r.serpapi_thumbnail ?? r.thumbnail,
    }));
}
