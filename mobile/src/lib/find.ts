// Kleding van buiten de app halen: zoeken op naam, een link lezen, een productfoto ophalen.
import { randomUUID } from "expo-crypto";
import { File, Paths } from "expo-file-system";
import { Platform } from "react-native";
import { AppError, invoke } from "./api";
import { type Product, readProduct } from "./product";

interface Hit { title: string; price?: number; currency?: string; source?: string; url: string; imageUrl?: string }

/** Zoekt bij alle winkels tegelijk. Zonder sleutel voor de zoekdienst is de lijst leeg en is er alleen een zoekadres. */
export async function findProducts(query: string): Promise<{ products: Product[]; ready: boolean; searchUrl: string }> {
  const res = await invoke<{ products: Hit[]; shopping: "serpapi" | "links"; search_url: string }>("find-product", { query });
  return {
    products: res.products.map(({ imageUrl, ...p }) => ({ ...p, images: imageUrl ? [imageUrl] : [] })),
    ready: res.shopping === "serpapi",
    searchUrl: res.search_url,
  };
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
