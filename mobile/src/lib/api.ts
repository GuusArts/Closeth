import { FunctionsHttpError } from "@supabase/supabase-js";
import { decode } from "base64-arraybuffer";
import { randomUUID } from "expo-crypto";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import type { Bucket } from "./storage";
import { supabase } from "./supabase";
import type { ClothingItem, Outfit, TryOnResult } from "./types";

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

/** Laat de gebruiker een foto kiezen of maken. Geeft undefined bij annuleren. */
export async function pickImage(source: PickSource): Promise<string | undefined> {
  if (source === "camera") {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) throw new AppError("Geef Closeth toegang tot je camera in de instellingen.");
  }
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 1 };
  const result =
    source === "camera"
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled || !result.assets?.[0]) return undefined;
  return result.assets[0].uri;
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
  const ref = await ImageManipulator.manipulate(opts.uri).resize({ width: opts.maxWidth }).renderAsync();
  const saved = await ref.saveAsync({ format: SaveFormat.JPEG, compress: 0.8, base64: true });
  if (!saved.base64) throw new AppError("Kon de foto niet verwerken");

  const path = `${opts.folder}/${randomUUID()}.jpg`;
  const { error } = await supabase.storage
    .from(opts.bucket)
    .upload(path, decode(saved.base64), { contentType: "image/jpeg", upsert: false });
  if (error) throw new AppError(`Uploaden mislukt: ${error.message}`);
  return path;
}

/** Roept een edge function aan en zet foutresponses om naar een AppError met leesbare melding. */
export async function invoke<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T>(name, { body });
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

export function classifyItem(itemId: string) {
  return invoke<{ ok: boolean; item?: ClothingItem; reason?: string }>("classify-item", { item_id: itemId });
}

export function generateOutfits(params: {
  occasion?: string;
  season?: string;
  weather?: string;
  count?: number;
  anchor_item_id?: string;
}) {
  return invoke<{ outfits: (Outfit & { item_ids: string[] })[] }>("generate-outfits", params);
}

export function tryOn(outfitId: string, photoPath?: string) {
  return invoke<{ tryon: TryOnResult; result_url?: string; skipped: number; note?: string }>("try-on", {
    outfit_id: outfitId,
    ...(photoPath ? { photo_path: photoPath } : {}),
  });
}

export const OUTFIT_SELECT =
  "id, name, source, occasion, season, reasoning, is_favorite, created_at, outfit_items ( position, clothing_items ( * ) )";

/** Kiest/maakt een pasfoto, uploadt hem en zet hem als standaard in het profiel. */
export async function replaceBodyPhoto(userId: string, source: PickSource): Promise<string | undefined> {
  const uri = await pickImage(source);
  if (!uri) return undefined;
  const path = await uploadImage({ uri, bucket: "photos", folder: `${userId}/body`, maxWidth: 1080 });
  const { error } = await supabase.from("profiles").update({ default_photo_path: path }).eq("id", userId);
  if (error) throw new AppError(`Opslaan mislukt: ${error.message}`);
  return path;
}
