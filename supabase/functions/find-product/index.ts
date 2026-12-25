// Haalt kleding van buiten de app: zoeken op naam, een winkelpagina lezen of een productfoto ophalen.
//
// POST { query: string }  -> { products: Product[], shopping: "serpapi" | "links", search_url }
// POST { check: true }    -> { ready }: is er een SERPAPI_KEY?
// POST { page: string }   -> { url, html }: alleen de productgegevens uit de kop van die pagina
// POST { image: string }  -> { type, base64 }
// POST { photo: string }  -> { matches: Match[], ready }: zoekt met een eigen foto (pad in de opslag) naar dezelfde kleding.
//   Dat gaat via Google Lens en werkt alleen met een SERPAPI_KEY; zonder sleutel is ready false en opent de app Google zelf.
//
// De telefoon leest pagina's en foto's zelf; page en image zijn er voor de webversie en als
// reserve, want een browser mag niet zomaar bij andere sites. Weigert een winkel ons, dan
// laten we dat zo: de app opent dan gewoon de winkel zelf.
import { Buffer } from "node:buffer";
import { HttpError, serve } from "../_shared/http.ts";
import { searchByPhoto, searchProducts, shoppingConfigured, shoppingSearchUrl } from "../_shared/shopping.ts";
import { logUsage, usageLast24h, userClient } from "../_shared/supabase.ts";

const DAILY_FIND_LIMIT = Number(Deno.env.get("DAILY_FIND_LIMIT") ?? "30");
const MAX_PAGE = 4_000_000, MAX_IMAGE = 10_000_000;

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

serve(async (req) => {
  const body = await req.json().catch(() => ({}));
  const { supabase, userId } = await userClient(req);
  const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

  const query = text(body.query, 120);
  if (query) {
    if ((await usageLast24h(supabase, "find")) >= DAILY_FIND_LIMIT) throw new HttpError(429, "Je hebt vandaag al vaak gezocht. Morgen kan het weer.");
    const products = await searchProducts(query, 20);
    if (shoppingConfigured) await logUsage(supabase, userId, "find");
    return { products, shopping: shoppingConfigured ? "serpapi" : "links", search_url: shoppingSearchUrl(query) };
  }

  if (body.check === true) return { ready: shoppingConfigured };
  const photo = text(body.photo, 300);
  if (photo) {
    if (!shoppingConfigured) return { matches: [], ready: false };
    if ((await usageLast24h(supabase, "find")) >= DAILY_FIND_LIMIT) throw new HttpError(429, "Je hebt vandaag al vaak gezocht. Morgen kan het weer.");
    // Alleen je eigen foto's: de opslag geeft geen adres voor die van een ander. Na tien minuten werkt het adres niet meer.
    const { data } = await supabase.storage.from("wardrobe").createSignedUrl(photo, 600);
    if (!data?.signedUrl) throw new HttpError(404, "Foto niet gevonden");
    await logUsage(supabase, userId, "find");
    return { matches: await searchByPhoto(data.signedUrl), ready: true };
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
