// Haalt uit een winkelpagina welk product erop staat.
//
// Vrijwel elke webwinkel zet dat er voor zoekmachines netjes bij (schema.org en og-kenmerken);
// daar lezen we alleen de naam, het merk, de prijs en de foto's uit.

export interface Product {
  title: string;
  brand?: string;
  price?: number;
  currency?: string;
  /** Waar het vooral van gemaakt is, als de winkel dat zegt. */
  material?: string;
  /** Naam van de winkel. */
  source?: string;
  url: string;
  /** Grootste of eerste foto vooraan. */
  images: string[];
  /** 0-1: staat het stuk los op de foto? Weten we alleen uit het zoekresultaat. */
  clean?: number;
}

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", euro: "€", eacute: "é", egrave: "è", euml: "ë", iuml: "ï", ouml: "ö", uuml: "ü" };
function plain(text: string): string {
  return text
    .replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (all, code: string) => {
      if (code[0] !== "#") return NAMED[code.toLowerCase()] ?? all;
      const n = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : "";
    })
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
const word = (v: unknown): string | undefined => {
  const t = typeof v === "string" ? plain(v) : isObject(v) ? word(v.name) : undefined;
  return t || undefined;
};

function amount(v: unknown): number | undefined {
  if (typeof v === "number") return v > 0 ? v : undefined;
  if (typeof v !== "string") return undefined;
  const digits = v.replace(/[^\d.,]/g, "");
  // 1.299,95 en 1,299.95: het laatste teken met twee cijfers erachter is de komma.
  const m = digits.match(/^(.*?)[.,](\d{1,2})$/);
  const n = m ? Number(`${m[1].replace(/[.,]/g, "")}.${m[2]}`) : Number(digits.replace(/[.,]/g, ""));
  return n > 0 && Number.isFinite(n) ? n : undefined;
}

function absolute(src: unknown, base: string): string | undefined {
  if (typeof src !== "string" || !src.trim() || src.startsWith("data:")) return undefined;
  try {
    const url = new URL(plain(src).replace(/ /g, "%20"), base);
    if (url.protocol === "http:") url.protocol = "https:";
    return url.protocol === "https:" ? url.href : undefined;
  } catch {
    return undefined;
  }
}

function imagesOf(v: unknown): unknown[] {
  return list(v).flatMap((i) => (isObject(i) ? list(i.contentUrl ?? i.url ?? i.src) : [i]));
}

/** Alle objecten in de productgegevens, ook als ze diep genest zitten. */
function objects(v: unknown, depth = 0): Json[] {
  if (depth > 5) return [];
  if (Array.isArray(v)) return v.flatMap((x) => objects(x, depth + 1));
  if (!isObject(v)) return [];
  return [v, ...["@graph", "mainEntity", "itemListElement", "item"].flatMap((k) => objects(v[k], depth + 1))];
}
const isA = (o: Json, ...types: string[]) => list(o["@type"]).some((t) => types.includes(String(t).split("/").pop()!));

function parseJson(text: string): unknown {
  const body = text.replace(/^\s*(?:<!\[CDATA\[|\/\*.*?\*\/|<!--)?/, "").replace(/(?:\]\]>|-->)?\s*$/, "");
  try {
    return JSON.parse(body);
  } catch {
    try {
      // Sommige winkels laten echte regeleinden in een tekst staan.
      return JSON.parse(body.replace(/[\u0000-\u001f]+/g, " "));
    } catch {
      return undefined;
    }
  }
}

function attributes(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) out[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? "";
  return out;
}

const shopName = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\d?\./, "");
  } catch {
    return undefined;
  }
};

/**
 * html hoeft alleen de titel, de meta-kenmerken en de ld+json-blokken te bevatten. onPage zijn de grote foto's die
 * op de pagina zelf te zien zijn, voor winkels die ze niet bij de gegevens zetten. undefined als er geen product op staat.
 */
export function readProduct(html: string, pageUrl: string, onPage: string[] = []): Product | undefined {
  const meta = new Map<string, string[]>();
  for (const [tag] of html.matchAll(/<meta\s[^>]*>/gi)) {
    const a = attributes(tag), key = (a.property ?? a.name ?? a.itemprop ?? "").toLowerCase();
    if (key && a.content) meta.set(key, [...(meta.get(key) ?? []), a.content]);
  }
  const first = (...keys: string[]) => keys.map((k) => meta.get(k)?.[0]).find(Boolean);

  const found = [...html.matchAll(/<script[^>]+ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].flatMap((m) => objects(parseJson(m[1])));
  const products = found.filter((o) => isA(o, "Product", "ProductGroup", "IndividualProduct") && word(o.name));
  const here = pageUrl.split(/[?#]/)[0];
  // Staan er meer op de pagina (tips onderaan), dan is die met het adres van de pagina de goede.
  const ld =
    products.find((o) => absolute(o.url ?? o["@id"], pageUrl)?.split(/[?#]/)[0] === here) ?? products.find((o) => o.offers) ?? products[0];
  const variants = ld ? list(ld.hasVariant).filter(isObject) : [];
  const variant = variants.find((v) => absolute(v.url, pageUrl) === pageUrl) ?? variants[0];

  const offers = [ld, variant].flatMap((o) => list(o?.offers)).flatMap((o) => (isObject(o) ? [o, ...list(o.offers).filter(isObject)] : []));
  const offer = offers.find((o) => amount(o.price ?? o.lowPrice)) ?? offers.find((o) => o.priceSpecification);
  const spec = list(offer?.priceSpecification).find(isObject);
  const price = amount(offer?.price ?? offer?.lowPrice ?? spec?.price) ?? amount(first("product:price:amount", "og:price:amount", "product:sale_price:amount", "price"));

  if (!ld && price === undefined && !/product/i.test(first("og:type") ?? "")) return undefined;
  const name = word(ld?.name) ?? word(first("og:title", "twitter:title")) ?? word(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]);
  if (!name) return undefined;

  const seen = new Set<string>();
  const told = [variant?.image, ld?.image, meta.get("og:image:secure_url"), meta.get("og:image"), meta.get("twitter:image")].flatMap(imagesOf);
  const images = (told.length ? told : onPage)
    .flatMap((src) => absolute(src, pageUrl) ?? [])
    .filter((src) => {
      // Dezelfde foto in een ander formaat telt maar een keer.
      const key = src.split("?")[0];
      return !/\.(svg|gif|ico)$|favicon|logo|placeholder|sprite/i.test(key) && !seen.has(key) && Boolean(seen.add(key));
    });
  if (images.length === 0) return undefined;

  const color = word(variant?.color ?? ld?.color);
  const currency = String(offer?.priceCurrency ?? spec?.priceCurrency ?? first("product:price:currency", "og:price:currency", "pricecurrency") ?? "").toUpperCase();
  return {
    // De kleur staat vaak los van de naam; samen herkennen we het stuk beter.
    title: color && /^[a-zà-ÿ ]{3,20}$/i.test(color) && !name.toLowerCase().includes(color.toLowerCase()) ? `${name} ${color.toLowerCase()}` : name,
    brand: word(ld?.brand) ?? word(first("product:brand", "og:brand")),
    price,
    currency: price && /^[A-Z]{3}$/.test(currency) ? currency : undefined,
    source: word(first("og:site_name")) ?? shopName(pageUrl),
    url: pageUrl,
    images: images.slice(0, 6),
  };
}

/** Is dit een link, of iets om op te zoeken? */
export function linkIn(text: string): string | undefined {
  const m = text.trim().match(/https?:\/\/[^\s<>"']+/i)?.[0] ?? (/^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(text.trim()) ? `https://${text.trim()}` : undefined);
  return m?.replace(/^http:/i, "https:").replace(/[.,)]+$/, "");
}

/** Dit draait in de winkelpagina zelf en stuurt alleen de titel, de kenmerken en de productgegevens terug. */
export const READ_PAGE = `(function(){try{
var t=[].slice.call(document.querySelectorAll('title,meta[property],meta[name],meta[itemprop],script[type*="ld+json"]')).map(function(e){return e.outerHTML}).join("\\n").slice(0,600000);
var big=[].slice.call(document.images).filter(function(i){var r=i.getBoundingClientRect();return i.naturalWidth>=300&&i.naturalHeight>=300&&r.width>120}).slice(0,8).map(function(i){return i.currentSrc||i.src});
window.ReactNativeWebView.postMessage(JSON.stringify({html:t,url:location.href,big:big}));
}catch(e){}})();true;`;
