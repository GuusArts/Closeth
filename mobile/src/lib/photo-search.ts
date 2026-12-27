// Een betere foto van een stuk dat je al hebt: zoeken met je eigen foto of iets plakken dat je zelf vond.
import { AppError, addPhotos, choosePhoto, invoke, MAX_PHOTOS } from "./api";
import { filesOf } from "./fabric";
import { fetchPhoto, findProducts, piecesOn, readLink, thumb } from "./find";
import { linkIn, type Product } from "./product";
import { supabase } from "./supabase";
import type { ClothingItem, ItemPhoto } from "./types";

export interface Match {
  title: string;
  source?: string;
  url: string;
  imageUrl: string;
  thumbUrl: string;
}
export interface Found {
  /** Klaar om te laten zien; de eerste is het waarschijnlijkst. */
  images: string[];
  product?: Product;
}

/** Zo lang kan Google bij je foto. */
const MINUTES = 10;

async function signed(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from("wardrobe").createSignedUrl(path, MINUTES * 60);
  if (error) throw new AppError("Je foto is nu niet te openen. Probeer het zo nog eens.");
  return data.signedUrl;
}

/** Het adres waarmee Google met deze foto zoekt. Er gaat pas iets weg als je het opent. */
export const lensUrl = async (path: string) => `https://lens.google.com/uploadbyurl?hl=nl&url=${encodeURIComponent(await signed(path))}`;

/** Zoekt met deze foto bij alle winkels van de productzoeker. Heb je het stuk aan, dan alleen met dat deel van de foto. */
export async function searchByPhoto({ path, piece, pieces }: ItemPhoto): Promise<Match[]> {
  if (piece && (pieces?.length ?? 0) > 1) {
    const photo = await fetchPhoto(await signed(path)), part = (await piecesOn(photo)).pieces.find((p) => p.piece === piece)?.box;
    if (part) {
      const { products } = await findProducts({ photo, part, piece });
      return products.map((p) => ({ title: p.title, source: p.source, url: p.url, imageUrl: p.images[0], thumbUrl: thumb(p.images[0], 400) }));
    }
  }
  return (await invoke<{ matches: Match[] }>("find-product", { photo: path })).matches;
}

/** Google zet zijn eigen adres om een foto heen; hier halen we het echte adres eruit. */
export function realLink(link: string): { image?: string; page?: string } {
  try {
    const url = new URL(link);
    if (/(^|\.)google\./.test(url.hostname)) {
      const image = url.searchParams.get("imgurl") ?? undefined, page = url.searchParams.get("imgrefurl") ?? url.searchParams.get("url") ?? undefined;
      if (image || page) return { image, page };
    }
    return /\.(jpe?g|png|webp)$/i.test(url.pathname) ? { image: link } : { page: link };
  } catch {
    return { page: link };
  }
}

/** Haalt de foto's op achter een geplakte link: van een productpagina, of de foto zelf. */
export async function photosBehind(text: string): Promise<Found> {
  const link = linkIn(text);
  if (!link) throw new AppError("Daar staat geen foto of link in. Kopieer er een en plak nog eens.");
  const { image, page } = realLink(link);
  if (image) {
    try {
      return { images: [await fetchPhoto(image)] };
    } catch {
      // Dan misschien via de pagina eromheen.
    }
  }
  const product = page ? await readLink(page) : undefined;
  if (product) return { images: product.images, product };
  if (page && !image) {
    // Sommige foto's hebben een adres dat er niet als een foto uitziet.
    const photo = await fetchPhoto(page).catch(() => undefined);
    if (photo) return { images: [photo] };
  }
  throw new AppError("Deze winkel laat zich niet uitlezen. Houd de foto zelf ingedrukt en kies Kopieer, of bewaar hem en kies hem uit je galerij.");
}

/** Zet een gevonden foto bij het stuk en maakt hem de definitieve. Je eigen foto's en kenmerken blijven staan. */
export async function takePhoto(userId: string, item: ClothingItem, uri: string, product?: Product): Promise<void> {
  let photos: ItemPhoto[] = item.photos?.length ? item.photos : item.image_path ? [{ path: item.image_path, cutout_path: item.cutout_path, cutout_ratio: item.cutout_ratio }] : [];
  const local = await fetchPhoto(uri);
  if (photos.length >= MAX_PHOTOS) {
    // Vol: de minst nette foto maakt plaats, maar nooit de foto die nu aan de rail hangt.
    const worst = photos.filter((p) => p.path !== item.image_path).reduce((a, b) => ((b.quality ?? 0) < (a.quality ?? 0) ? b : a));
    photos = photos.filter((p) => p !== worst);
    await supabase.storage.from("wardrobe").remove(filesOf([worst.path, worst.cutout_path]));
  }
  const known = new Set(photos.map((p) => p.path));
  await addPhotos(userId, { ...item, photos }, [local], { keepFields: true });
  const { data } = await supabase.from("clothing_items").select("photos").eq("id", item.id).single();
  const added = ((data?.photos ?? []) as ItemPhoto[]).find((p) => !known.has(p.path));
  if (!added?.cutout_path) throw new AppError("Op die foto is geen kledingstuk te vinden. Kies een foto waar het los op staat.");
  await choosePhoto(item.id, added);
  if (product?.brand && !item.brand) await supabase.from("clothing_items").update({ brand: product.brand }).eq("id", item.id);
}
