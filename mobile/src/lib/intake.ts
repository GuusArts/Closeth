// De ophangrij: foto's en winkelstukken worden op de achtergrond verwerkt.
//
// Je hoeft nergens op te wachten: maak de volgende foto, of ga terug naar je rek. Ook als
// het toevoegscherm dicht is loopt de rij door, en wat bij het afsluiten van de app nog niet
// klaar was, gaat de volgende keer vanzelf verder (resumeIntake).
import { randomUUID } from "expo-crypto";
import { useSyncExternalStore } from "react";
import { AppError, classifyItem, errorMessage, MAX_PHOTOS, type UncertainField, uploadImage, wakeEyes } from "./api";
import { wardrobeChanged } from "./changes";
import { done as buzz } from "./feel";
import { fetchPhoto, keepPhoto, shotsOf } from "./find";
import type { Product } from "./product";
import { supabase } from "./supabase";
import type { ClothingItem, ItemPhoto, Piece } from "./types";

/** Wat er op het label stond. Dat gaat voor op wat een winkel of het netwerk denkt. */
export interface Facts { title?: string; brand?: string; price?: number; currency?: string; materials?: string[] }

export interface Job {
  id: string;
  /** Foto's op het toestel, of adressen van productfoto's. */
  photos: string[];
  /** Hoeveel daarvan al verstuurd zijn. */
  sent: number;
  state: "waiting" | "busy" | "done" | "failed";
  item?: ClothingItem;
  uncertain: UncertainField[];
  /** 0-1: hoe netjes de uitsnede is. */
  quality?: number;
  error?: string;
  product?: Product;
  facts?: Facts;
  /** Staat er meer op de foto: dit stuk is het. */
  piece?: Piece;
  /** false: iets uit de winkel dat je eerst wilt proeven. */
  owned: boolean;
}

const AT_ONCE = 2;
/** Vanaf hier staat het stuk los op een rustige achtergrond: die ene foto is dan genoeg. */
const CLEAN = 0.7;
let jobs: Job[] = [];
let user: string | undefined;
const listeners = new Set<() => void>();

function set(next: Job[]) {
  jobs = next;
  listeners.forEach((l) => l());
}
const patch = (id: string, change: Partial<Job>) => set(jobs.map((j) => (j.id === id ? { ...j, ...change } : j)));
const find = (id: string) => jobs.find((j) => j.id === id);

/** Zet een foto in je opslag. Van een winkel gaat dat rechtstreeks; lukt dat niet, dan via het toestel. */
async function store(uri: string, shop: boolean): Promise<ItemPhoto> {
  const kept = shop && /^https:/.test(uri) ? await keepPhoto(uri) : undefined;
  const path = kept ?? (await uploadImage({ uri: await fetchPhoto(uri), bucket: "wardrobe", folder: user!, maxWidth: 1280 }));
  return shop ? { path, shop } : { path };
}

async function work(id: string) {
  patch(id, { state: "busy", error: undefined });
  wakeEyes();
  try {
    let job = find(id);
    if (job?.product && !job.item && job.sent === 0) {
      // Het zoekresultaat heeft een foto; op de productpagina staat vaak een mooiere, zonder iemand erin.
      const product = job.product, more = await shotsOf(product);
      if (more) patch(id, { photos: more.images.slice(0, more.clean >= CLEAN ? 1 : 3), product: { ...product, brand: product.brand ?? more.brand, material: more.material } });
      job = find(id);
    }
    // Er kan onder het werken nog een foto bij komen; daarom een rondje.
    do {
      if (!job || !user) return;
      const fresh = job.photos.slice(job.sent, MAX_PHOTOS);
      const shop = Boolean(job.product), photos = await Promise.allSettled(fresh.map((uri) => store(uri, shop)));
      const ready = photos.flatMap((p) => (p.status === "fulfilled" ? [job?.piece ? { ...p.value, piece: job.piece, picked: true } : p.value] : []));
      const failed = photos.find((p) => p.status === "rejected");
      // Van een winkel mag er best een foto ontbreken, van jezelf niet.
      if (failed && (!job.product || ready.length === 0)) throw failed.reason;

      let item = job.item;
      if (!item) {
        const p = job.product, f = job.facts;
        const { data, error } = await supabase
          .from("clothing_items")
          .insert({
            user_id: user,
            image_path: ready[0].path,
            photos: ready,
            owned: job.owned,
            ...((p || f) && {
              shop_title: p?.title ?? f?.title ?? null,
              brand: p?.brand ?? f?.brand ?? null,
              ...(f?.price ? { price: f.price, currency: f.currency ?? null } : { price: p?.price ?? null, currency: p?.currency ?? null }),
              ...((f?.materials?.length || p?.material) && { materials: f?.materials?.length ? f.materials : [p!.material] }),
            }),
            ...(p && { shop_url: p.url, shop_source: p.source ?? null }),
          })
          .select()
          .single();
        if (error) throw new AppError(`Opslaan mislukt: ${error.message}`);
        item = data as ClothingItem;
      } else if (ready.length) {
        const now = item.photos?.length ? item.photos : item.image_path ? [{ path: item.image_path }] : [];
        const all = [...now, ...ready].slice(0, MAX_PHOTOS);
        const { error } = await supabase.from("clothing_items").update({ photos: all }).eq("id", item.id);
        if (error) throw new AppError(`Opslaan mislukt: ${error.message}`);
        item = { ...item, photos: all };
      }
      patch(id, { item, sent: job.sent + fresh.length });

      const res = await classifyItem(item.id);
      patch(id, res.ok && res.item ? { item: res.item, uncertain: res.uncertain ?? [], quality: res.quality, error: undefined } : { error: "Geen kleding herkend" });
      job = find(id);
    } while (job && job.sent < Math.min(job.photos.length, MAX_PHOTOS));
    if (!job) return;
    patch(id, { state: job.error ? "failed" : "done" });
    if (!job.error) buzz();
  } catch (err) {
    patch(id, { state: "failed", error: errorMessage(err) });
  } finally {
    wardrobeChanged();
    next();
  }
}

function next() {
  const free = AT_ONCE - jobs.filter((j) => j.state === "busy").length;
  jobs.filter((j) => j.state === "waiting").slice(0, Math.max(0, free)).forEach((j) => work(j.id));
}

function push(added: Omit<Job, "id" | "sent" | "state" | "uncertain">[]): string[] {
  const fresh: Job[] = added.map((j) => ({ ...j, id: randomUUID(), sent: 0, state: "waiting", uncertain: [] }));
  set([...fresh.reverse(), ...jobs]);
  next();
  return fresh.map((j) => j.id);
}

/** Hangt eigen foto's op; elke binnenste lijst is een kledingstuk. Geeft de id's terug. owned: false is eerst passen. piece: om dit stuk op de foto gaat het. */
export function hangPhotos(userId: string, pieces: string[][], owned = true, facts?: Facts, piece?: Piece): string[] {
  user = userId;
  return push(pieces.map((photos) => ({ photos: photos.slice(0, MAX_PHOTOS), owned, facts, piece })));
}

/** Hangt een product uit een winkel op: in je kast, of eerst op proef. */
export function hangProduct(userId: string, product: Product, owned: boolean, facts?: Facts): string {
  user = userId;
  // Drie foto's is genoeg om de mooiste uitsnede te kiezen; meer zijn meestal details.
  return push([{ photos: product.images.slice(0, 3), product, owned, facts }])[0];
}

/** Nog een foto van hetzelfde stuk. */
export function addToJob(id: string, uri: string) {
  const job = find(id);
  if (!job || job.photos.length >= MAX_PHOTOS) return;
  patch(id, { photos: [...job.photos, uri], ...(job.state === "busy" ? {} : { state: "waiting" }) });
  next();
}

export function retryJob(id: string) {
  patch(id, { state: "waiting", error: undefined });
  next();
}

/** Haalt een kaartje uit de rij; het kledingstuk zelf blijft bestaan. */
export const dismissJob = (id: string) => set(jobs.filter((j) => j.id !== id));

/** Gekocht of toch niet: dan hangt het ook niet meer in de rij. */
export const forgetItem = (itemId: string) => set(jobs.filter((j) => j.item?.id !== itemId));

/** Ruimt op wat klaar is, bijvoorbeeld als het toevoegscherm dichtgaat. */
export const clearDone = () => set(jobs.filter((j) => j.state !== "done"));

/** Gaat verder met wat de vorige keer niet afkwam. */
export async function resumeIntake(userId: string) {
  if (user !== userId) set([]);
  user = userId;
  const { data } = await supabase.from("clothing_items").select("*").in("ai_status", ["pending", "processing"]).not("image_path", "is", null).limit(20);
  const known = new Set(jobs.map((j) => j.item?.id));
  const left = ((data ?? []) as ClothingItem[]).filter((i) => !known.has(i.id));
  if (left.length) push(left.map((item) => ({ photos: [], item, owned: item.owned })));
}

export function useIntake(): Job[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => jobs,
    () => jobs,
  );
}
