import { FunctionsHttpError } from "@supabase/supabase-js";
import { randomUUID } from "expo-crypto";
import * as ImagePicker from "expo-image-picker";
import { Platform } from "react-native";
import { filesOf } from "./fabric";
import { shrink } from "./shrink";
import type { Bucket } from "./storage";
import { FUNCTIONS, supabase } from "./supabase";
import type { Category, Season } from "./taxonomy";
import type { ClothingItem, ItemPhoto, TryOnResult, Piece } from "./types";

/** Fout met een Nederlandse, toonbare melding en optioneel HTTP-status. */
export class AppError extends Error {
  constructor(message: string, public status?: number) {
    super(message);
  }
}

export function errorMessage(err: unknown): string {
  if (err instanceof AppError) return err.message;
  if (err instanceof Error) return err.message;
  return "Er ging iets mis";
}

export type PickSource = "camera" | "library";

const awake = new Map<string, number>();
/**
 * Maakt functies op de server alvast wakker, terwijl jij nog kiest of een foto nog onderweg is. Na een halve minuut stilte
 * slapen ze weer, en opstarten duurt een tot drie seconden. Lukt het niet, dan starten ze gewoon bij het echte verzoek.
 */
export function wake(...names: string[]) {
  for (const name of names) {
    if (Date.now() - (awake.get(name) ?? 0) < 15_000) continue;
    awake.set(name, Date.now());
    fetch(`${FUNCTIONS}/${name}`, { method: "OPTIONS" }).catch(() => {});
  }
}
/** Bekijken en uitknippen: allebei nodig voor een nieuwe foto. */
export const wakeEyes = () => wake("classify-item", "cut-photo");

/** Laat de gebruiker een foto kiezen of maken. Geeft undefined bij annuleren. */
export async function pickImage(source: PickSource): Promise<string | undefined> {
  return (await pickImages(source, 1))[0];
}

/** Als pickImage, maar uit de galerij kun je er meerdere tegelijk kiezen. Leeg bij annuleren. */
export async function pickImages(source: PickSource, max: number): Promise<string[]> {
  wakeEyes();
  // In een browser opent de tik zelf de camera; eerst iets vragen kost de tik zijn geldigheid.
  if (source === "camera" && Platform.OS !== "web") {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) throw new AppError("Geef Closeth toegang tot je camera in de instellingen.");
  }
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 1 };
  const result =
    source === "camera"
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(
          max > 1 ? { ...options, allowsMultipleSelection: true, selectionLimit: max, orderedSelection: true } : options,
        );
  return result.canceled ? [] : result.assets.slice(0, max).map((a) => a.uri);
}

/**
 * Verkleint een foto op het toestel en uploadt hem naar Supabase Storage.
 * Verkleinen scheelt opslag, dataverkeer en AI-tokens (= kosten).
 */
export async function uploadImage(opts: {
  uri: string;
  bucket: Bucket;
  folder: string; // bv. `${uid}` of `${uid}/body`
  maxWidth: number;
}): Promise<string> {
  const photo = await shrink(opts.uri, opts.maxWidth);
  if (!photo) throw new AppError("Kon de foto niet verwerken");

  const path = `${opts.folder}/${randomUUID()}.jpg`;
  const { error } = await supabase.storage
    .from(opts.bucket)
    .upload(path, photo, { contentType: "image/jpeg", upsert: false });
  if (error) throw new AppError(`Uploaden mislukt: ${error.message}`);
  return path;
}

/** Roept een edge function aan en zet foutresponses om naar een AppError met leesbare melding. */
export async function invoke<T>(name: string, body: Record<string, unknown>): Promise<T> {
  let { data, error } = await supabase.functions.invoke<T>(name, { body });
  // 546: de gratis server was even door zijn rekentijd heen. Vlak daarna is er weer ruimte.
  for (let turn = 1; turn <= 2 && error instanceof FunctionsHttpError && (error.context as Response).status === 546; turn++) {
    await new Promise((r) => setTimeout(r, turn * (600 + Math.random() * 900)));
    ({ data, error } = await supabase.functions.invoke<T>(name, { body }));
  }
  // Sessie voorbij, bijvoorbeeld na een nieuw wachtwoord op een ander toestel: vernieuwen, en lukt dat niet, dan kom je vanzelf bij het inloggen.
  if (error instanceof FunctionsHttpError && (error.context as Response).status === 401) {
    const { data: fresh } = await supabase.auth.refreshSession();
    if (fresh.session) ({ data, error } = await supabase.functions.invoke<T>(name, { body }));
  }
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const res = error.context as Response;
      let message = "Er ging iets mis bij de server";
      try {
        const payload = (await res.json()) as { error?: string };
        if (payload.error) message = payload.error;
      } catch {
        // geen JSON-body
      }
      throw new AppError(friendly(res.status, message), res.status);
    }
    throw new AppError("Geen verbinding met de server. Controleer je internet.");
  }
  return data as T;
}

function friendly(status: number, message: string): string {
  if (status === 401) return "Je sessie is verlopen. Log opnieuw in.";
  if (status === 429) return message || "Je hebt je daglimiet bereikt. Probeer het morgen opnieuw.";
  if (status === 503) return message || "Deze functie is tijdelijk niet beschikbaar.";
  return message;
}

// ---- Functies ---------------------------------------------------------------

/** Velden waar de herkenner niet zeker van is. */
export type UncertainField = "category" | "subcategory" | "primary_color" | "pattern" | "materials";

/** Zoveel foto's kan een kledingstuk hebben. */
export const MAX_PHOTOS = 5;
/** Onder deze kwaliteit is een uitsnede meestal niet netjes; gekozen op 40 testfoto's. */
export const GOOD_CUTOUT = 0.57;

interface Classified {
  ok: boolean;
  /** Foto's die nog bekeken moeten worden. */
  pending?: number;
  item?: ClothingItem;
  reason?: string;
  uncertain?: UncertainField[];
  /** 0-1: hoe netjes de gekozen uitsnede is. */
  quality?: number;
}

/** Bekijkt alle foto's van een stuk, een per verzoek. keepFields: alleen de foto's bijwerken. */
export async function classifyItem(itemId: string, opts: { keepFields?: boolean; onProgress?: (left: number) => void } = {}): Promise<Classified> {
  for (let i = 0; i <= MAX_PHOTOS; i++) {
    const res = await invoke<Classified>("classify-item", { item_id: itemId, keep_fields: opts.keepFields ?? false });
    if (!res.pending) return res;
    opts.onProgress?.(res.pending);
  }
  throw new AppError("Het bekijken van de foto's duurt te lang. Probeer het later nog eens.");
}

/** Draait de gekozen foto een kwartslag verder en knipt hem opnieuw uit. */
export const turnItem = (itemId: string) => invoke<{ ok: boolean }>("classify-item", { item_id: itemId, turn: true });

/** Neemt een ander stuk van de gekozen foto: de broek in plaats van de schoen. */
export const takePiece = (itemId: string, piece: Piece) => invoke<{ ok: boolean }>("classify-item", { item_id: itemId, piece });

/** Strijkt de gekozen foto opnieuw, bijvoorbeeld omdat je een andere stof koos. */
export const ironItem = (itemId: string) => invoke<{ ok: boolean }>("classify-item", { item_id: itemId, iron: true });

/** Een veeg: halve dikte en punten (x, y, x, y, ...), gemeten in breedtes van de uitsnede. */
export interface Stroke { r: number; at: number[] }
/** Haalt weg wat je van de uitsnede hebt geveegd. */
export const wipeItem = (itemId: string, wipe: Stroke[]) => invoke<{ ok: boolean }>("cut-photo", { item_id: itemId, wipe });

/** Uploadt extra foto's bij een stuk en laat alles opnieuw samen bekijken. */
export async function addPhotos(
  userId: string,
  item: ClothingItem,
  uris: string[],
  opts: { keepFields?: boolean; onProgress?: (left: number) => void } = {},
): Promise<Classified> {
  const paths = await Promise.all(uris.map((uri) => uploadImage({ uri, bucket: "wardrobe", folder: userId, maxWidth: 1280 })));
  const now: ItemPhoto[] = item.photos?.length ? item.photos : item.image_path ? [{ path: item.image_path }] : [];
  const { error } = await supabase
    .from("clothing_items")
    .update({ photos: [...now, ...paths.map((path) => ({ path }))].slice(0, MAX_PHOTOS) })
    .eq("id", item.id);
  if (error) throw new AppError(`Opslaan mislukt: ${error.message}`);
  return classifyItem(item.id, opts);
}

/** Maakt een andere foto de definitieve. */
export async function choosePhoto(itemId: string, photo: ItemPhoto) {
  const { error } = await supabase
    .from("clothing_items")
    .update({ image_path: photo.path, cutout_path: photo.cutout_path ?? null, cutout_ratio: photo.cutout_ratio ?? null })
    .eq("id", itemId);
  if (error) throw new AppError(`Opslaan mislukt: ${error.message}`);
}

export interface Wish {
  occasion?: string;
  season?: Season;
  /** Gevoelstemperatuur in graden. */
  temperature?: number;
  wet?: boolean;
  /** Uit elk rijtje moet er een bij, en deze juist niet. Id's van stukken. */
  want?: string[][];
  avoid?: string[];
  feel?: "warm" | "luchtig";
}
export interface Suggested {
  item_ids: string[];
  feedback: FitFeedback | null;
}

/** Bedenkt outfits voor aan het rek, rond de stukken die vast hangen. Er wordt niets bewaard. */
export function suggestOutfits(wish: Wish & { pins?: string[]; today?: string; seen?: string[]; count?: number }) {
  return invoke<{ outfits: Suggested[] }>("rate-outfit", { suggest: true, ...wish });
}

/** Een stuk uit de winkel naast je eigen kast. */
export interface Judged {
  id: string;
  /** Met hoeveel van je eigen stukken het samengaat, en met hoeveel we het vergeleken. */
  goes: number;
  of: number;
  /** Een eigen stuk van dezelfde soort en kleur. */
  twin: { id: string; name: string } | null;
  /** De beste outfits ermee, uit je eigen kast. */
  outfits: { item_ids: string[]; score: number | null }[];
}

/** Past dit bij wat je al hebt? Hooguit vier stukken tegelijk. */
export async function judgeItems(ids: string[], season: Season): Promise<Judged[]> {
  for (let round = 0; round < 12; round++) {
    const res = await invoke<{ pending?: number; verdicts?: Judged[] }>("rate-outfit", { judge: ids, season });
    if (res.verdicts) return res.verdicts;
  }
  throw new AppError("Het vergelijken met je kast duurt te lang. Probeer het later nog eens.");
}

export interface ShopIdea {
  name: string;
  category: Category;
  /** Waar je op zoekt bij winkels. */
  query: string;
  reasoning: string;
}

/** Wat je kast het beste aanvult. */
export function shopIdeas(params: { season?: string; count?: number }) {
  return invoke<{ ideas: ShopIdea[] }>("shop-suggestions", params);
}

/** Gekocht: winkelsuggestie wordt een gewoon kledingstuk in je kast. */
export async function markOwned(itemId: string): Promise<void> {
  const { error } = await supabase.from("clothing_items").update({ owned: true }).eq("id", itemId);
  if (error) throw new AppError(`Opslaan mislukt: ${error.message}`);
}

/** Alle bestanden van een stuk: foto's, uitsneden en wat daarbij hoort. */
export const filesOfItem = (item: Pick<ClothingItem, "image_path" | "cutout_path" | "photos">) =>
  filesOf([item.image_path, item.cutout_path, ...(item.photos ?? []).flatMap((p) => [p.path, p.cutout_path])]);

/** Verwijdert een winkelsuggestie, inclusief productfoto. */
export async function removeSuggestion(item: Pick<ClothingItem, "id" | "image_path" | "cutout_path" | "photos">): Promise<void> {
  const files = filesOfItem(item);
  if (files.length) await supabase.storage.from("wardrobe").remove(files);
  const { error } = await supabase.from("clothing_items").delete().eq("id", item.id);
  if (error) throw new AppError(`Verwijderen mislukt: ${error.message}`);
}

/** "€ 59,95" — of undefined als er geen prijs is. */
export function formatPrice(item: Pick<ClothingItem, "price" | "currency">): string | undefined {
  if (item.price == null) return undefined;
  try {
    return new Intl.NumberFormat("nl-NL", { style: "currency", currency: item.currency ?? "EUR" }).format(item.price);
  } catch {
    return `€ ${item.price}`;
  }
}

export function tryOn(outfitId: string, photoPath?: string) {
  return invoke<{ tryon: TryOnResult; result_url?: string; skipped: number; note?: string }>("try-on", {
    outfit_id: outfitId,
    ...(photoPath ? { photo_path: photoPath } : {}),
  });
}

export interface FitSwap {
  remove_id: string;
  add_id: string;
  add_name: string;
  score: number;
}
/** Oordeel van het pasmodel; alle getallen 0-100. */
export interface FitFeedback {
  score: number;
  verdict: string;
  text: string;
  color: number;
  pattern: number;
  style: number;
  good: string[];
  improve: string[];
  weakest_id: string | null;
  swap: FitSwap | null;
  /** Hoe strak elk paar aan elkaar zit, 0-100. */
  pairs: { a_id: string; b_id: string; score: number }[];
  /** Wat er nog bij kan, met de score van de outfit mét dat stuk. Beste eerst. */
  adds?: { id: string; score: number }[];
}

/** Bekijkt en knipt een paar foto's uit die dat nog niet zijn. */
export function prepareItems() {
  return invoke<{ pending: number; done: number }>("rate-outfit", { prepare: true });
}

/** Beoordeelt een outfit. Nieuwe foto's worden in porties bekeken, dus soms zijn er meer rondes nodig. */
export async function rateOutfit(
  target: { outfit_id: string } | { item_ids: string[] },
  cancelled: () => boolean = () => false,
): Promise<FitFeedback | undefined> {
  for (let round = 0; round < 12 && !cancelled(); round++) {
    const res = await invoke<{ pending: number; feedback?: FitFeedback }>("rate-outfit", target);
    if (res.feedback) return res.feedback;
  }
  if (cancelled()) return undefined;
  throw new AppError("Het beoordelen duurt te lang. Probeer het later nog eens.");
}

export const OUTFIT_SELECT =
  "id, score, name, source, occasion, season, reasoning, is_favorite, created_at, outfit_items ( position, clothing_items ( * ) )";

/** Kiest/maakt een pasfoto, uploadt hem en zet hem als standaard in het profiel. */
export async function replaceBodyPhoto(userId: string, source: PickSource): Promise<string | undefined> {
  const uri = await pickImage(source);
  if (!uri) return undefined;
  const path = await uploadImage({ uri, bucket: "photos", folder: `${userId}/body`, maxWidth: 1080 });
  const { error } = await supabase.from("profiles").update({ default_photo_path: path }).eq("id", userId);
  if (error) throw new AppError(`Opslaan mislukt: ${error.message}`);
  return path;
}
