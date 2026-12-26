import type { Fabric } from "./fabric";
import type { Category, Formality, Season } from "./taxonomy";

export type AiStatus = "pending" | "processing" | "done" | "failed";

export interface ItemPhoto {
  path: string;
  cutout_path?: string | null;
  cutout_ratio?: number | null;
  /** 0-1: hoe netjes de uitsnede is. */
  quality?: number;
  /** De foto komt van een winkel: die is al gestreken en goed belicht. */
  shop?: boolean;
  /** Zoveel kwartslagen met de klok mee staat het stuk op deze foto rechtop. */
  turn?: number;
  /** Welk stuk van de foto dit is, en wat er nog meer op staat: bij een schoen aan je voet ook je broek en je sok. */
  piece?: Piece;
  pieces?: Piece[];
  /** Dat stuk koos je zelf. */
  picked?: boolean;
}

/** Wat het uitknippen uit elkaar houdt op een foto (supabase/functions/_shared/cnn/parts.ts). */
export type Piece = "boven" | "jas" | "jurk" | "onder" | "schoen" | "sok" | "tas" | "hoofd" | "overig";

/** Een deel van een foto: links, boven, breedte en hoogte, elk van 0 tot 1. */
export type Part = [number, number, number, number];

export interface ClothingItem {
  id: string;
  user_id: string;
  /** Kan leeg zijn bij een winkelsuggestie zonder productfoto. */
  image_path: string | null;
  name: string | null;
  category: Category | null;
  subcategory: string | null;
  colors: string[];
  primary_color: string | null;
  pattern: string | null;
  materials: string[];
  seasons: Season[];
  formality: Formality | null;
  warmth: number | null;
  /** De stof: bepaalt hoe strak het gestreken wordt en hoe het beweegt (lib/fabric.ts). */
  fabric?: Fabric | null;
  /** true: zelf gekozen, dus daar komt het herkennen niet meer aan. */
  fabric_by_hand?: boolean;
  style_tags: string[];
  brand: string | null;
  notes: string | null;
  /** Uitgeknipte foto (PNG), als dat gelukt is. */
  cutout_path?: string | null;
  cutout_ratio?: number | null;
  fit_version?: number | null;
  /** Alle foto's van dit stuk; image_path is de gekozen foto. Leeg = alleen image_path. */
  photos?: ItemPhoto[] | null;
  ai_status: AiStatus;
  ai_error: string | null;
  times_worn: number;
  /** Laatste dag dat je het droeg (jjjj-mm-dd). */
  last_worn?: string | null;
  /** In de was: hangt even niet aan het rek. */
  in_wash?: boolean;
  created_at: string;
  /** false = online winkelsuggestie, nog niet in je kast. */
  owned: boolean;
  shop_title: string | null;
  shop_url: string | null;
  shop_source: string | null;
  price: number | null;
  currency: string | null;
  /** Waarom dit stuk je kast aanvult (winkelsuggesties). */
  reasoning: string | null;
}

export interface OutfitItemLink {
  position: number;
  clothing_items: ClothingItem | null;
}

export interface Outfit {
  id: string;
  name: string;
  source: "manual" | "ai";
  occasion: string | null;
  season: string | null;
  reasoning: string | null;
  /** 0-100, zodra het pasmodel de outfit beoordeeld heeft. */
  score?: number | null;
  is_favorite: boolean;
  created_at: string;
  outfit_items?: OutfitItemLink[];
}

/** Een kledingstuk op een dag. */
export interface Wear {
  worn_on: string;
  item_id: string;
  outfit_id: string | null;
}

/** Wat je voor een dag hebt klaargelegd. */
export interface Plan {
  day: string;
  item_ids: string[];
  occasion: string | null;
}

/** Je oordeel over een combinatie; item_ids is gesorteerd. */
export interface Taste {
  item_ids: string[];
  verdict: "like" | "dislike" | "never";
}

export interface TryOnResult {
  id: string;
  outfit_id: string | null;
  photo_path: string;
  result_path: string | null;
  status: AiStatus;
  error: string | null;
  created_at: string;
}

export interface Profile {
  id: string;
  display_name: string | null;
  default_photo_path: string | null;
  daily_tryon_limit: number;
}

/** Items van een outfit, gesorteerd op positie. */
export function outfitItems(outfit: Outfit): ClothingItem[] {
  return [...(outfit.outfit_items ?? [])]
    .sort((a, b) => a.position - b.position)
    .map((l) => l.clothing_items)
    .filter((x): x is ClothingItem => Boolean(x));
}
