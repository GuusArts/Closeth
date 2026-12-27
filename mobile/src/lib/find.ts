// Kleding van buiten de app halen: zoeken op naam, een link lezen, een productfoto ophalen.
import { encode } from "base64-arraybuffer";
import { randomUUID } from "expo-crypto";
import { File, Paths } from "expo-file-system";
import { Platform } from "react-native";
import { AppError, invoke } from "./api";
import { type Product, readProduct } from "./product";
import { shrink } from "./shrink";
import type { Part, Piece } from "./types";

interface Hit { title: string; price?: number; currency?: string; source?: string; url: string; imageUrl?: string }
interface Found {
  products: Product[];
  searchUrl: string;
  /** Je typte alleen de code van een label: een stijlcode, of het nummer onder de streepjes. */
  code?: "style" | "bar";
}

export type Gender = "heren" | "dames";

/** Wat je net zocht, staat er meteen weer. Alleen zolang de app open is. */
const kept = new Map<string, Found>();

/** Wat er op een foto te zien is, en om welk stuk het waarschijnlijk gaat. */
export interface Spotted { piece?: Piece; /** Er staat nog iets anders op. */ others?: boolean; pieces: { piece: Piece; box: Part }[] }

/** Kijkt welke stukken er op een foto staan. Lukt dat niet, dan zoeken we gewoon met de hele foto. */
export async function piecesOn(photo: string): Promise<Spotted> {
  try {
    const small = await shrink(photo, 640);
    return small ? await invoke<Spotted>("classify-item", { see: encode(small) }) : { pieces: [] };
  } catch {
    return { pieces: [] };
  }
}

/** Zoekt bij alle winkels tegelijk, op woorden of met een foto van het stuk. part: alleen met dit deel van de foto. piece: alleen dit soort stukken. */
export async function findProducts({ query, photo, part, piece, gender }: { query?: string; photo?: string; part?: Part; piece?: Piece; gender?: Gender }): Promise<Found> {
  const key = photo ? undefined : `${query?.trim().toLowerCase()}|${gender ?? ""}`, known = key && kept.get(key);
  if (known) return known;
  let snap: { type: string; base64: string } | undefined;
  if (photo) {
    // Klein is genoeg om het te herkennen, en gaat in de winkel ook met een streepje bereik.
    const small = await shrink(photo, 640, part);
    if (!small) throw new AppError("Deze foto is niet te openen. Probeer een andere.");
    snap = { type: "image/jpeg", base64: encode(small) };
  }
  const res = await invoke<{ products: Hit[]; search_url: string; code?: Found["code"] }>("find-product", { query, snap, piece, gender });
  const found: Found = { code: res.code, products: res.products.filter((p) => p.imageUrl).map(({ imageUrl, ...p }) => ({ ...p, images: [imageUrl!] })), searchUrl: res.search_url };
  if (key && found.products.length) {
    kept.set(key, found);
    if (kept.size > 30) kept.delete(kept.keys().next().value!);
  }
  return found;
}

/** Alle foto's van een product, de mooiste voorop. undefined als deze winkel dat niet los geeft. */
export const shotsOf = (p: Product) =>
  invoke<{ product?: { title: string; brand?: string; material?: string; images: string[]; clean: number } }>("find-product", { product: p.url, like: p.images[0] }).then((r) => r.product, () => undefined);

/** Zet een productfoto meteen in je opslag, zonder omweg via het toestel. undefined als dat niet kan. */
export const keepPhoto = (url: string) => invoke<{ path?: string }>("find-product", { keep: url }).then((r) => r.path, () => undefined);

/** Dezelfde foto, maar niet groter dan nodig is om hem te laten zien. */
export function thumb(url: string, width: number): string {
  if (!/^https:\/\/(cdn\.shopify\.com\/|[^/]+\/cdn\/shop\/)/.test(url)) return url;
  const at = new URL(url);
  at.searchParams.set("width", String(Math.round(width)));
  at.searchParams.delete("height");
  return at.href;
}

/** Leest een productpagina. undefined als de winkel dat niet toelaat of er geen product op staat; open dan de winkel zelf. */
export async function readLink(url: string): Promise<Product | undefined> {
  try {
    if (Platform.OS === "web") {
      // Een browser mag niet zomaar bij andere sites, dus gaat het langs onze eigen functie.
      const page = await invoke<{ url: string; html: string }>("find-product", { page: url });
      return readProduct(page.html, page.url);
    }
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 9000);
    try {
      const res = await fetch(url, { signal: stop.signal, headers: { Accept: "text/html" } });
      return res.ok ? readProduct(await res.text(), res.url || url) : undefined;
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return undefined;
  }
}

/** Zet een productfoto van internet klaar op het toestel, zodat hij net als een eigen foto verwerkt kan worden. */
export async function fetchPhoto(url: string): Promise<string> {
  if (!/^https:/i.test(url)) return url;
  if (Platform.OS !== "web") {
    try {
      return (await File.downloadFileAsync(url, new File(Paths.cache, `winkel-${randomUUID()}`))).uri;
    } catch {
      // Dan via de server.
    }
  }
  const { type, base64 } = await invoke<{ type: string; base64: string }>("find-product", { image: url });
  if (!base64) throw new AppError("De productfoto is niet op te halen");
  return `data:${type};base64,${base64}`;
}
