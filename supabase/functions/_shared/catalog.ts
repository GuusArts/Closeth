// Zoekt kleding in heel veel winkels tegelijk, gratis en zonder sleutel.
//
// Dit is de productzoeker die Shopify zelf voor apps heeft gemaakt (shopify.dev/docs/agents/catalog): alle winkels die
// op Shopify draaien, van Patta en Carhartt WIP tot tweedehands, met foto, prijs en link. Zoeken kan met woorden en met een foto.
//
// Spelregels van Shopify: resultaten alleen laten zien aan wie zoekt, met de winkel en de link erbij, en niet bewaren. Daarom
// gaat er niets uit het zoekresultaat de database in; hang je iets op, dan lezen we de productpagina van de winkel zelf.
import { Buffer } from "node:buffer";
import { decode } from "./cnn/image.ts";
import type { Piece } from "./cnn/parts.ts";
import { type Code, type Coded, carries, codeIn, sameColor, stem, stylesOf, twinsIn } from "./codes.ts";
import { apart, judgeShot, type Shot } from "./packshot.ts";
import type { Product } from "./shopping.ts";

const ENDPOINT = "https://catalog.shopify.com/api/ucp/mcp";
/** Zo stelt de app zich voor. Is ons eigen kaartje niet te lezen, dan het voorbeeld van Shopify. */
const CARDS = [Deno.env.get("AGENT_PROFILE") ?? "https://closeth.vercel.app/ucp.json", "https://shopify.dev/ucp/agent-profiles/examples/2026-08-25/valid-with-capabilities.json"];
const COUNTRY = (Deno.env.get("SHOP_COUNTRY") ?? "nl").toUpperCase(), LANGUAGE = (Deno.env.get("SHOP_LANGUAGE") ?? "nl").toLowerCase();
/** Kleding, tassen en accessoires, sieraden en schoenen. */
const WEAR = ["aa"];
/** Truien, shirts, vesten en jassen: op een foto lijkt een vest op een jas, dus die zoeken we samen. */
const UPPER = ["aa-1-13", "aa-1-1-2", "aa-1-1-7", "aa-1-1-8", "aa-1-10-2", "aa-1-10-6"];
/** De afdelingen waar een stuk van een foto hangt (shopify.github.io/product-taxonomy). Zo krijg je bij een shirt geen broeken. */
export const SHELVES: Record<Piece, string[]> = {
  boven: UPPER, jas: UPPER, jurk: ["aa-1-4", "aa-1-9"], onder: ["aa-1-12", "aa-1-14", "aa-1-15", "aa-1-16", "aa-1-1-1", "aa-1-1-4"], schoen: ["aa-8"],
  sok: ["aa-1-18"], tas: ["aa-5", "lb-1"], hoofd: ["aa-2-17", "aa-2-18"], overig: ["aa-2", "aa-6"],
};
/** Vinden we op die afdeling minder dan dit, dan zoeken we toch overal. */
const FEW = 4;

export const GENDERS = { heren: "Male", dames: "Female" } as const;
/** Staat er een kleur in de zoekwoorden, dan vragen we precies die kleurvariant; anders krijg je de eerste foto van elk product. */
const COLORS: [RegExp, string[]][] = [
  [/\b(donker)?blauwe?\b|\bblue\b/, ["Blue", "Navy"]], [/\b(navy|marine(blauwe?)?)\b/, ["Navy", "Blue"]], [/\bzwarte?\b|\bblack\b/, ["Black"]], [/\bwitte?\b|\bwhite\b/, ["White"]],
  [/\bgrijze?\b|\bgr[ae]y\b|\bantraciet\b/, ["Gray"]], [/\b(donker)?groene?\b|\bgreen\b|\bkhaki\b|\bolijf(groene?)?\b/, ["Green"]], [/\brode?\b|\brood\b|\bred\b|\bbordeaux\b/, ["Red"]],
  [/\bro[zs]e\b|\bpink\b/, ["Pink"]], [/\bpaarse?\b|\blila\b|\bpurple\b/, ["Purple"]], [/\bgele?\b|\bgeel\b|\byellow\b/, ["Yellow"]], [/\boranje\b|\borange\b/, ["Orange"]],
  [/\bbruine?\b|\bbrown\b|\bcamel\b/, ["Brown"]], [/\bbeige\b|\bcr[eè]me\b|\bzand\b/, ["Beige"]],
];
/** Zonder sleutel zijn er tien resultaten per keer, en twee keer per zoekopdracht. */
const PER_PAGE = 10, PAGES = 2;
export interface Ask {
  query?: string;
  /** Een foto om op te lijken. */
  image?: { type: string; base64: string };
  gender?: keyof typeof GENDERS;
  /** Dit stuk van de foto zoeken we. */
  piece?: Piece;
}

interface Raw {
  title?: string;
  media?: { type?: string; url?: string }[];
  variants?: { url?: string; price?: { amount?: number; currency?: string }; seller?: { name?: string }; media?: { type?: string; url?: string }[] }[];
}

interface Answer { products?: Raw[]; pagination?: { has_next_page?: boolean; cursor?: string } }

async function ask(card: string, catalog: unknown, again = true): Promise<Answer> {
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "search_catalog", arguments: { meta: { "ucp-agent": { profile: card } }, catalog } } }),
    signal: AbortSignal.timeout(12_000),
  });
  const text = await res.text();
  if (res.status === 429 && again) {
    // Zonder sleutel mag het niet te snel achter elkaar; een tel later kan het wel.
    await new Promise((done) => setTimeout(done, 1100 + Math.random() * 500));
    return ask(card, catalog, false);
  }
  if (!res.ok) throw new Error(`${res.status} ${text.slice(0, 160)}`);
  const out = JSON.parse(text) as { result?: { isError?: boolean; structuredContent?: Answer } };
  const found = out.result?.structuredContent;
  if (!found?.products) throw new Error(`geen antwoord: ${text.slice(0, 200)}`);
  return found;
}

const big = (url: string, width: number) => {
  const u = new URL(url);
  u.searchParams.set("width", String(width));
  u.searchParams.set("format", "jpg");
  return u.href;
};
/** Net als sized, maar dan past de hele foto in een vierkant van side. */
export const fits = (url: string, side: number): string | undefined => {
  const at = sized(url, side);
  return at && `${at}&height=${side}`;
};
/** Deze winkels geven een foto in elke maat die je vraagt, altijd als JPEG. */
export const sized = (url: string, width: number): string | undefined => (/^https:\/\/cdn\.shopify\.com\//.test(url) || /^https:\/\/[^/]+\/cdn\/shop\//.test(url) ? big(url, width) : undefined);

async function shot(url: string): Promise<Shot | undefined> {
  const small = sized(url, 96);
  if (!small) return undefined;
  try {
    const res = await fetch(small, { signal: AbortSignal.timeout(4000) });
    if (!res.ok || !/jpeg/.test(res.headers.get("content-type") ?? "")) { await res.body?.cancel(); return undefined; }
    return judgeShot(decode(new Uint8Array(await res.arrayBuffer())));
  } catch {
    return undefined;
  }
}

export interface Hit extends Product {
  /** 0-1: staat het stuk los op de foto? */
  clean?: number;
}

/** Vraagt de productzoeker; lukt het met ons eigen kaartje niet, dan met het voorbeeld van Shopify. */
async function gather(what: Record<string, unknown>, pages: number): Promise<Raw[]> {
  const found: Raw[] = [];
  let card = CARDS[0], cursor: string | undefined;
  for (let page = 0; page < pages; page++) {
    try {
      const { products = [], pagination } = await ask(card, { view: "compact", context: { address_country: COUNTRY, language: LANGUAGE, currency: "EUR" }, ...what, pagination: { limit: PER_PAGE, ...(cursor && { cursor }) } });
      found.push(...products);
      cursor = pagination?.has_next_page ? pagination.cursor : undefined;
      if (!cursor) break;
    } catch (err) {
      console.error("productzoeker", card, err instanceof Error ? err.message : err);
      if (page) break; // De eerste tien zijn er al.
      if (card === CARDS.at(-1)) throw err;
      card = CARDS[1];
      page--;
    }
  }
  return found;
}

function hitsOf(found: Raw[]): Hit[] {
  const seen = new Set<string>(), hits: Hit[] = [];
  for (const p of found) {
    const v = p.variants?.[0], photo = [...(v?.media ?? []), ...(p.media ?? [])].find((m) => m.type === "image" && m.url?.startsWith("https:"))?.url;
    if (!p.title || !v?.url || !photo || seen.has(photo)) continue;
    seen.add(photo);
    hits.push({ title: p.title, price: v.price?.amount ? v.price.amount / 100 : undefined, currency: v.price?.currency, source: v.seller?.name?.trim(), url: v.url, imageUrl: photo });
  }
  return hits;
}

/** Stukken die los op de foto staan komen eerst, want van een foto met iemand erin wordt de uitsnede veel minder. */
async function looseFirst(hits: Hit[]): Promise<Hit[]> {
  const shots = await Promise.all(hits.map((h) => shot(h.imageUrl!)));
  return hits
    .map((h, i) => ({ h: { ...h, clean: shots[i]?.clean }, at: i + ((shots[i]?.clean ?? 0) < 0.7 ? hits.length : 0) }))
    .sort((a, b) => a.at - b.at)
    .map((x) => x.h);
}

/** Haalt het productbestandje van een winkel op; undefined als die dat niet geeft. */
export type Load = (link: URL) => Promise<File | undefined>;

export async function searchCatalog({ query, image, gender, piece }: Ask, load?: Load): Promise<Hit[]> {
  const code = query && load ? codeIn(query) : undefined;
  if (code?.alone) return looseFirst(await byCode(query!, code, load!));
  const words = query?.toLowerCase() ?? "", color = COLORS.find(([r]) => r.test(words))?.[1];
  const attributes = [...(color ? [{ name: "Color", values: color }] : []), ...(gender ? [{ name: "Target gender", values: [GENDERS[gender]] }] : [])];
  const on = async (categories: string[]) => hitsOf(await gather({
    ...(query && { query }),
    ...(image && { like: [{ image: { content_type: image.type, data: image.base64 } }] }),
    filters: { ships_to: { country: COUNTRY }, available: true, categories, ...(attributes.length && { attributes }) },
  }, PAGES));
  let hits = piece ? await on(SHELVES[piece]) : [];
  if (hits.length < FEW) hits = await on(WEAR);
  if (!code) return looseFirst(hits);
  // "asics 1203B481-021": precies dat stuk voorop, de rest erachter.
  const exact = await proven(hits, code, load!), rest = hits.filter((h) => !exact.some((x) => x.at === h));
  return [...(await looseFirst(exact.map((x) => x.hit))), ...(await looseFirst(rest))];
}

/**
 * De productzoeker geeft altijd iets terug, ook als hij een code niet kent: dan krijg je sokken. Daarom kijken we bij elke
 * winkel zelf na of het stuk die code echt heeft.
 */
async function proven(hits: Hit[], code: Code, load: Load): Promise<{ at: Hit; hit: Hit }[]> {
  const files = await Promise.all(hits.map((h) => load(new URL(h.url!)).catch(() => undefined)));
  return hits.flatMap((at, i) => {
    const file = files[i] ?? { title: at.title }, on = carries(file, code);
    if (!on) return [];
    const link = new URL(at.url!), own = on.find((v) => String(v.id) === link.searchParams.get("variant"));
    if (own || !on[0]?.id) return [{ at, hit: at }];
    // De code hoort bij een andere kleur dan de zoeker liet zien.
    link.searchParams.set("variant", String(on[0].id));
    const photo = on[0].featured_image?.src;
    return [{ at, hit: { ...at, url: link.href, ...(photo && { imageUrl: whole(photo) }) } }];
  });
}

async function byCode(query: string, code: Code, load: Load): Promise<Hit[]> {
  // Een streepjescode kent de productzoeker niet; dan is Google de weg.
  if (code.bar) return [];
  // Eerst winkels die hierheen sturen; hangt het al bij je in de winkel, dan is elke goede foto ook goed.
  for (const filters of [{ ships_to: { country: COUNTRY }, available: true, categories: WEAR }, { available: false, categories: WEAR }]) {
    const found = await proven(hitsOf(await gather({ query, filters }, 1)), code, load);
    if (found.length) return found.map((x) => x.hit);
  }
  return [];
}

/** Zo los moet het stuk erop staan, en zo veel beter dan bij de winkel die je koos. */
const LOOSE = 0.7, BETTER = 0.15;
/** Zoekt bij andere winkels een losse foto van precies hetzelfde stuk, aan de hand van de streepjescode of het artikelnummer. */
export async function looseShot(file: File, link: URL, own: { clean: number; tone?: number[]; images: string[] }, load: Load): Promise<string | undefined> {
  const mine = sameColor(file, link.searchParams.get("variant")), code = stem(mine) || [...stylesOf(file, mine)][0], brand = file.vendor ?? "";
    const name = file.title!.toLowerCase().includes(brand.toLowerCase()) ? file.title! : `${brand} ${file.title}`;
  // Op naam, op code en op de foto zelf: elke winkel noemt hetzelfde stuk weer anders.
  const small = fits(own.images[0], 480), photo = small && (await fetch(small, { signal: AbortSignal.timeout(4000) }).then((res) => (res.ok ? res.arrayBuffer() : undefined)).catch(() => undefined));
  const filters = { available: false, categories: WEAR };
  const asks = [{ query: name }, ...(code ? [{ query: code }] : []), ...(photo ? [{ like: [{ image: { content_type: "image/jpeg", data: Buffer.from(photo).toString("base64") } }] }] : [])];
  const found = await Promise.all(asks.map((a) => gather({ ...a, filters }, 1).catch((): Raw[] => [])));
  const seen = new Set([link.host + link.pathname]), others: URL[] = [];
  for (const h of found.flatMap(hitsOf)) {
    const at = new URL(h.url!), key = at.host + at.pathname;
    if (!seen.has(key)) { seen.add(key); others.push(at); }
  }
  const shots = await Promise.all(others.slice(0, 26).map(async (at) => {
    const other = await load(at).catch(() => undefined), twin = other && twinsIn(other, file, mine);
    if (!twin) return undefined;
    if (twin.variants[0]?.id) at.searchParams.set("variant", String(twin.variants[0].id));
    const best = await readFile(other!, at);
    // Alleen de streepjescode zegt ook iets over de kleur; anders moet die op de foto kloppen.
    const alike = twin.sure === 3 || (own.tone && best?.tone && apart(own.tone, best.tone) < (twin.sure === 2 ? 0.8 : 0.5));
    return best && alike && best.clean >= LOOSE && best.clean > own.clean + BETTER ? { best, sure: twin.sure } : undefined;
  }));
  return shots.filter((s) => s !== undefined).sort((a, b) => b.sure - a.sure || b.best.clean - a.best.clean)[0]?.best.images[0];
}

/** Kleiner dan dit heeft uitsnijden geen zin: er zijn dan toch niet meer pixels. */
const SHARP = 1300;
type Size = { width: number; height: number };
/** Vraagt de winkel alleen het deel van de foto waar het kledingstuk op staat. Alle pixels gaan zo naar de stof en niet naar de achtergrond. */
function closer(url: string, shot: Shot | undefined, size: Size | undefined): string {
  if (!shot || !size || shot.clean < 0.7 || !sized(url, 96)) return url;
  const [l, t, r, b] = shot.box, w = Math.round((r - l) * size.width), h = Math.round((b - t) * size.height);
  if (Math.max(size.width, size.height) < SHARP || Math.min(w, h) < 200 || (w > 0.92 * size.width && h > 0.92 * size.height)) return url;
  const at = new URL(url);
  for (const [k, v] of Object.entries({ crop: "region", crop_left: Math.floor(l * size.width), crop_top: Math.floor(t * size.height), crop_width: w, crop_height: h })) at.searchParams.set(k, String(v));
  return at.href;
}

/** Zet de foto's van een product op volgorde: het stuk alleen en in de goede kleur voorop. like: de foto die je koos. */
export async function sortShots(images: string[], like?: string, sizes?: Map<string, Size>): Promise<{ images: string[]; clean: number; tone?: number[] }> {
  const all = images.slice(0, 10), shots = await Promise.all(all.map(shot));
  const want = (like && (shots[all.indexOf(like)] ?? (await shot(like)))) || shots[0];
  // De foto waar je op tikte krijgt voorrang: die verwacht je ook aan het rek.
  const name = (url: string) => url.split("?")[0].split("/").at(-1);
  const worth = (s: Shot | undefined, i: number) => (s ? s.clean - 0.6 * Math.max(0, Math.min(1, want ? apart(s.tone, want.tone) - 0.5 : 0)) - 0.02 * i + (like && name(all[i]) === name(like) ? 0.2 : 0) : -1);
  // Een foto met iemand erin in een heel andere kleur is bijna zeker een andere variant: die doet niet mee.
  const same = (s: Shot | undefined, url: string) => !s || !want || s.clean >= 0.7 || (like && name(url) === name(like)) || apart(s.tone, want.tone) <= 1;
  const order = all.map((url, i) => ({ url, shot: shots[i], w: worth(shots[i], i), clean: shots[i]?.clean ?? 0 })).filter((o) => same(o.shot, o.url)).sort((a, b) => b.w - a.w);
  return { images: order.map((o) => closer(o.url, o.shot, sizes?.get(o.url))), clean: order[0]?.clean ?? 0, tone: want?.tone };
}

/** Bijna elke winkel in de productzoeker geeft een product ook als kaal bestandje; dat is sneller en vollediger dan de pagina. */
export function productFile(link: URL): string | undefined {
  const m = link.pathname.match(/^(.*\/products\/[^/]+?)(?:\.js|\.json)?\/?$/);
  return m ? `https://${link.host}${m[1]}.js` : undefined;
}

/** Waar is het van gemaakt? Winkels schrijven dat erbij als "80% katoen, 20% polyester"; het grootste deel telt. */
const MADE: [RegExp, string][] = [
  [/kasjmier|cashmere|merino|\bwol\b|wollen|\bwool/, "wol"], [/linnen|linen/, "linnen"], [/zijde|\bsilk/, "zijde"], [/leather|\bleer\b|leder|rundleer/, "leer"], [/su[eè]de|nubuck/, "suède"],
  [/katoen|cotton/, "katoen"], [/viscose|rayon|modal|lyocell|tencel/, "viscose"], [/nylon|polyamide/, "nylon"], [/polyester|acryl|elast|spandex/, "synthetisch"],
];
export function madeOf(html: string): string | undefined {
  const text = html.replace(/<[^>]+>/g, " ").toLowerCase();
  let most = 0, found: string | undefined;
  for (const m of text.matchAll(/(\d{1,3})\s*%\s*((?:[a-zà-ÿ-]+\s*){1,4})/g)) {
    const share = Number(m[1]), made = MADE.find(([r]) => r.test(m[2]))?.[1];
    if (made && share <= 100 && share > most) { most = share; found = made; }
  }
  return found ?? text.match(/(?:materiaal|material|fabric|stof)\s*:?\s*([^.;\n]{3,40})/)?.slice(1).map((t) => MADE.find(([r]) => r.test(t))?.[1])[0];
}

export interface File extends Coded { vendor?: string; images?: string[]; media?: { src?: string; width?: number; height?: number }[]; featured_image?: string }

const whole = (src: string) => (src.startsWith("//") ? `https:${src}` : src);

/** Leest zo'n bestandje. like: de foto uit het zoekresultaat, voor de goede kleur. */
export async function readFile(file: File, link: URL, like?: string): Promise<{ title: string; brand?: string; material?: string; images: string[]; clean: number; tone?: number[] } | undefined> {
  const images = [...new Set((file.images ?? []).filter((s) => typeof s === "string").map(whole))].filter((s) => s.startsWith("https:"));
  if (!file.title || !images.length) return undefined;
  const name = (url: string) => url.split("?")[0].split("/").at(-1), all = file.variants ?? [];
  const id = link.searchParams.get("variant") ?? String(all.find((v) => like && v.featured_image?.src && name(v.featured_image.src) === name(like))?.id ?? "");
  const own = all.find((v) => String(v.id) === id)?.featured_image?.src;
  // De winkel zegt zelf welke foto bij welke kleur hoort. Tik je op de camel jas, dan mag de paarse er niet tussen zitten.
  const mine = new Set(own ? sameColor(file, id).map((v) => v.id) : []), good = new Set(all.flatMap((v) => (mine.has(v.id) && v.featured_image?.src ? [name(v.featured_image.src)] : [])));
  const wrong = new Set(own ? all.flatMap((v) => (!mine.has(v.id) && v.featured_image?.src && !good.has(name(v.featured_image.src)) ? [name(v.featured_image.src)] : [])) : []);
  const sizes = new Map((file.media ?? []).flatMap((m) => (m.src && m.width && m.height ? [[whole(m.src), { width: m.width, height: m.height }] as const] : [])));
  const sorted = await sortShots(images.filter((s) => !wrong.has(name(s))), own ? whole(own) : like ?? images[0], sizes);
  return { title: file.title, brand: file.vendor || undefined, material: madeOf(file.description ?? ""), ...sorted };
}
