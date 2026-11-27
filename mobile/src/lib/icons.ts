import type { IconName } from "@/components/Icon";
import type { Category, Season } from "./taxonomy";

/** Icoon per kledingcategorie. */
export const CATEGORY_ICONS: Record<Category, IconName> = {
  top: "top",
  bottom: "bottom",
  dress: "dress",
  outerwear: "outerwear",
  shoes: "shoes",
  accessory: "accessory",
};

/** Icoon per seizoen. */
export const SEASON_ICONS: Record<Season, IconName> = {
  spring: "spring",
  summer: "summer",
  autumn: "autumn",
  winter: "winter",
};

/** Icoon per gelegenheid (sleutel = Nederlands label in de app). */
export const OCCASION_ICONS: Record<string, IconName> = {
  Werk: "work",
  Casual: "casual",
  Date: "date",
  Feest: "party",
  Sport: "sport",
  Bruiloft: "wedding",
};
