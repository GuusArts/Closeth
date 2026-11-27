// Echte producten zoeken bij online winkels.
//
// Met SERPAPI_KEY (gratis plan: 250 zoekopdrachten per maand) via Google
// Shopping: titel, prijs, winkel, productfoto en link. Zonder sleutel krijg je
// alleen een zoeklink naar Google Shopping (geen foto, dus ook niet te passen).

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

/** Zoekt het best passende product; geeft undefined als er niets bruikbaars is. */
export async function searchProduct(query: string): Promise<Product | undefined> {
  if (!SERPAPI_KEY) return undefined;
  const params = new URLSearchParams({
    engine: "google_shopping",
    q: query,
    gl: COUNTRY,
    hl: LANGUAGE,
    num: "10",
    api_key: SERPAPI_KEY,
  });
  const res = await fetch(`https://serpapi.com/search.json?${params}`);
  if (!res.ok) {
    console.error("serpapi", res.status, (await res.text()).slice(0, 200));
    return undefined;
  }
  const out = await res.json() as {
    shopping_results?: {
      title?: string; price?: string; extracted_price?: number; source?: string;
      link?: string; product_link?: string; thumbnail?: string; serpapi_thumbnail?: string;
    }[];
  };
  const hit = (out.shopping_results ?? []).find((r) => r.title && (r.thumbnail || r.serpapi_thumbnail));
  if (!hit) return undefined;
  return {
    title: hit.title!,
    price: hit.extracted_price,
    currency: currencyOf(hit.price),
    source: hit.source,
    url: hit.link ?? hit.product_link ?? shoppingSearchUrl(query),
    imageUrl: hit.serpapi_thumbnail ?? hit.thumbnail,
  };
}
