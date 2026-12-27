// Haalt kleding van buiten de app: zoeken op naam of met een foto, een winkelpagina lezen of een productfoto ophalen.
//
// POST { query?, snap?: { type, base64 }, piece?, gender?: "heren" | "dames" } -> { products, search_url, code?: "style" | "bar" }
//   Zoekt in alle Shopify-winkels tegelijk (_shared/catalog.ts, gratis), en met een SERPAPI_KEY ook bij Google Shopping.
//   piece: het stuk van de foto (cnn/parts.ts); dan zoeken we alleen op die afdeling.
//   query mag ook de code van een label zijn; dan komen er alleen stukken terug die die code echt hebben (_shared/codes.ts).
// POST { product: string, like?: string } -> { product? }: alle foto's van een productpagina, de beste voorop. Leeg als de winkel
//   dat niet zo geeft; probeer dan page. like: de foto die in het zoekresultaat stond.
//   Draagt iemand het op alle foto's, dan staat er een losse foto van een andere winkel voorop, als die precies dit stuk heeft.
// POST { keep: string }   -> { path? }: zet een productfoto meteen in je eigen opslag. Leeg als dat niet zonder de telefoon kan.
// POST { photo: string }  -> { matches: Match[] }: zoekt met een eigen foto (pad in de opslag) naar dezelfde kleding.
// POST { page: string }   -> { url, html }: alleen de productgegevens uit de kop van die pagina
// POST { image: string }  -> { type, base64 }
//
// De telefoon leest pagina's en foto's zelf; page en image zijn er voor de webversie en als
// reserve, want een browser mag niet zomaar bij andere sites. Weigert een winkel ons, dan
// laten we dat zo: de app opent dan gewoon de winkel zelf.
import { Buffer } from "node:buffer";
import { type File, fits, GENDERS, type Hit, type Load, looseShot, productFile, readFile, searchCatalog, sized } from "../_shared/catalog.ts";
import { isPiece } from "../_shared/cnn/parts.ts";
import { codeIn } from "../_shared/codes.ts";
import { HttpError, serve } from "../_shared/http.ts";
import { type Match, type Product, searchByPhoto, searchProducts, shoppingConfigured, shoppingSearchUrl, webSearchUrl } from "../_shared/shopping.ts";
import { logUsage, usageLast24h, userClient } from "../_shared/supabase.ts";

const DAILY_FIND_LIMIT = Number(Deno.env.get("DAILY_FIND_LIMIT") ?? "300");
const MAX_PAGE = 4_000_000, MAX_IMAGE = 10_000_000, MAX_SNAP = 1_500_000;
/** Groter dan dit kost te veel rekentijd bij het herkennen; dan verkleint de telefoon hem eerst. */
const MAX_SIDE = 1600;

/** Alleen gewone, openbare webadressen; nooit iets binnen een netwerk. */
function publicUrl(value: string): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new HttpError(400, "Dat is geen geldige link");
  }
  const host = url.hostname.toLowerCase();
  const named = /^([a-z0-9-]+\.)+[a-z][a-z0-9-]+$/.test(host) && !/(^|\.)(localhost|local|internal|home|lan|arpa)$/.test(host);
  if (url.protocol !== "https:" || !named || url.port || url.username) throw new HttpError(400, "Alleen gewone https-links kunnen geopend worden");
  return url;
}

/** Volgt doorverwijzingen zelf, zodat elke stap een openbaar adres moet zijn. */
async function get(address: string, accept: string): Promise<{ res: Response; url: URL }> {
  let url = publicUrl(address);
  for (let hop = 0; hop < 5; hop++) {
    const res = await fetch(url, { headers: { accept, "accept-language": "nl,en;q=0.7" }, redirect: "manual", signal: AbortSignal.timeout(12_000) })
      .catch(() => { throw new HttpError(502, "Deze winkel is niet bereikbaar"); });
    const next = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && next) {
      await res.body?.cancel();
      url = publicUrl(new URL(next, url).href);
      continue;
    }
    if (!res.ok) {
      await res.body?.cancel();
      throw new HttpError(502, "Deze winkel laat zich niet uitlezen");
    }
    return { res, url };
  }
  throw new HttpError(502, "Deze link verwijst te vaak door");
}

async function read(res: Response, max: number): Promise<Uint8Array<ArrayBuffer>> {
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const part of res.body ?? []) {
    size += part.length;
    if (size > max) throw new HttpError(413, "Dat is te groot om op te halen");
    parts.push(part);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

/** De langste kant van een JPEG, zonder hem uit te pakken; undefined als het geen gewone JPEG is. */
function jpegSide(b: Uint8Array): number | undefined {
  if (b[0] !== 0xff || b[1] !== 0xd8) return undefined;
  for (let i = 2; i + 9 < b.length && b[i] === 0xff;) {
    const kind = b[i + 1];
    if (kind >= 0xc0 && kind <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(kind)) return Math.max((b[i + 5] << 8) | b[i + 6], (b[i + 7] << 8) | b[i + 8]);
    i += 2 + ((b[i + 2] << 8) | b[i + 3]);
  }
  return undefined;
}

/** Het kale productbestandje van een winkel. */
const load: Load = async (link) => {
  const file = productFile(link);
  if (!file) return undefined;
  const { res } = await get(file, "application/json");
  return JSON.parse(new TextDecoder().decode(await read(res, MAX_PAGE))) as File;
};
/** Zo lang mag het zoeken naar een mooiere foto duren. */
const PATIENCE = 6000;

serve(async (req) => {
  const body = await req.json().catch(() => ({}));
  const { supabase, userId } = await userClient(req);
  const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

  const limit = async () => {
    if ((await usageLast24h(supabase, "find")) >= DAILY_FIND_LIMIT) throw new HttpError(429, "Je hebt vandaag al heel vaak gezocht. Morgen kan het weer.");
    await logUsage(supabase, userId, "find");
  };

  const query = text(body.query, 120), snap = body.snap as { type?: unknown; base64?: unknown } | undefined;
  if (query || snap) {
    if (snap && !(typeof snap.base64 === "string" && snap.base64.length < MAX_SNAP && /^[A-Za-z0-9+/]+=*$/.test(snap.base64) && /^image\/(jpeg|png|webp)$/.test(String(snap.type)))) {
      throw new HttpError(400, "Deze foto is niet te lezen");
    }
    await limit();
    const gender = Object.hasOwn(GENDERS, String(body.gender)) ? (body.gender as keyof typeof GENDERS) : undefined;
    const [near, wide] = await Promise.all([
      searchCatalog({ query: query || undefined, image: snap && { type: String(snap.type), base64: String(snap.base64) }, gender, piece: isPiece(body.piece) ? body.piece : undefined }, load).catch((err): Hit[] => {
        console.error("zoeken mislukt", err instanceof Error ? err.message : err);
        return [];
      }),
      query && !snap ? searchProducts(query, 10).catch((): Product[] => []) : [],
    ]);
    // Alleen een code getypt: dan zegt de app erbij dat dit precies dat stuk is, of waarom het niet lukt.
    const code = query && !snap ? codeIn(query) : undefined;
    return { products: [...near, ...wide], search_url: code ? webSearchUrl(query) : shoppingSearchUrl(query || "kleding"), ...(code?.alone && { code: code.bar ? "bar" : "style" }) };
  }

  const photo = text(body.photo, 300);
  if (photo) {
    await limit();
    // Alleen je eigen foto's: de opslag geeft die van een ander niet.
    const { data: file } = await supabase.storage.from("wardrobe").download(photo);
    if (!file) throw new HttpError(404, "Foto niet gevonden");
    const [near, wide] = await Promise.all([
      searchCatalog({ image: { type: file.type || "image/jpeg", base64: Buffer.from(await file.arrayBuffer()).toString("base64") } }),
      shoppingConfigured
        ? supabase.storage.from("wardrobe").createSignedUrl(photo, 600).then(({ data }) => (data ? searchByPhoto(data.signedUrl) : [])).catch((): Match[] => [])
        : [],
    ]);
    const matches: Match[] = near.map((h) => ({ title: h.title, source: h.source, url: h.url, imageUrl: sized(h.imageUrl!, 1280) ?? h.imageUrl!, thumbUrl: sized(h.imageUrl!, 400) ?? h.imageUrl! }));
    return { matches: [...wide, ...matches] };
  }

  const product = text(body.product, 2000);
  if (product) {
    const link = publicUrl(product), raw = await load(link).catch(() => undefined);
    const found = raw && (await readFile(raw, link, text(body.like, 2000) || undefined));
    if (!found) return {};
    const { tone, ...best } = found;
    if (best.clean < 0.7) {
      // Hier heeft iemand het aan. Misschien heeft een andere winkel van precies dit stuk een losse foto.
      const loose = await Promise.race([
        looseShot(raw, link, found, load).catch((err) => { console.error("losse foto", err instanceof Error ? err.message : err); return undefined; }),
        new Promise<undefined>((done) => setTimeout(() => done(undefined), PATIENCE)),
      ]);
      if (loose) return { product: { ...best, images: [loose, ...best.images], clean: 1 } };
    }
    return { product: best };
  }

  const keep = text(body.keep, 2000);
  if (keep) {
    const { res } = await get(fits(keep, 1280) ?? keep, "image/jpeg");
    const bytes = await read(res, MAX_IMAGE), side = jpegSide(bytes);
    if (!side || side > MAX_SIDE) return {};
    const path = `${userId}/${crypto.randomUUID()}.jpg`;
    const { error } = await supabase.storage.from("wardrobe").upload(path, bytes, { contentType: "image/jpeg" });
    if (error) throw new HttpError(502, "De productfoto is niet te bewaren");
    return { path };
  }

  const page = text(body.page, 2000);
  if (page) {
    const { res, url } = await get(page, "text/html");
    const html = new TextDecoder().decode(await read(res, MAX_PAGE));
    // Alleen wat over het product gaat: titel, kenmerken en de productgegevens voor zoekmachines.
    const parts = html.match(/<title[^>]*>[\s\S]*?<\/title>|<meta\s[^>]*>|<script[^>]+ld\+json[^>]*>[\s\S]*?<\/script>/gi) ?? [];
    return { url: url.href, html: parts.join("\n").slice(0, 600_000) };
  }

  const image = text(body.image, 2000);
  if (image) {
    const { res } = await get(image, "image/jpeg,image/png,image/webp");
    const type = (res.headers.get("content-type") ?? "").split(";")[0];
    if (!/^image\/(jpeg|png|webp|gif)$/.test(type)) throw new HttpError(415, "Dat is geen foto");
    return { type, base64: Buffer.from(await read(res, MAX_IMAGE)).toString("base64") };
  }

  throw new HttpError(400, "Geef een zoekterm, een pagina of een foto op");
});
