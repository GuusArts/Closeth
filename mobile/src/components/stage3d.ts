import { useSignedUrls } from "@/lib/storage";
import type { ClothingItem } from "@/lib/types";
import type { StyleProp, ViewStyle } from "react-native";

/** Wat de 3D-pagina terugmeldt (zie tailor/src/page.js). */
export type StageMessage =
  | { type: "ready" }
  | { type: "busy"; step: "photo" | "cut" | "sew" | "done"; id?: string }
  | { type: "done"; pieces: { id: string; sewn: boolean }[] }
  | { type: "tap"; key: string | null }
  | { type: "fail"; text: string };

export interface StagePiece {
  id: string;
  key: string;
  url: string;
  meta: { category: string | null; subcategory: string | null; name: string | null; pattern: string | null; materials: string[]; over?: boolean };
}

export interface Stage3DProps {
  pieces: StagePiece[];
  /** Jassen en vesten los dragen. */
  open?: boolean;
  /** Staat het podium in een pagina die zelf schuift? Dan draait alleen een veeg opzij. */
  inline?: boolean;
  /** Laat het gebreide maatje de kleren dragen. */
  mate?: boolean;
  /** Cijfer van het pasmodel (0-100) en of de outfit een favoriet is: daar reageert het maatje op. */
  score?: number;
  loved?: boolean;
  onMessage: (message: StageMessage) => void;
  style?: StyleProp<ViewStyle>;
}

/** Opdracht voor de pagina, als stukje JavaScript. */
export const wearScript = ({ pieces, open, inline, mate }: Pick<Stage3DProps, "pieces" | "open" | "inline" | "mate">) =>
  `window.closethWear&&window.closethWear(${JSON.stringify({ pieces, open: Boolean(open), inline: Boolean(inline), mate: Boolean(mate) })});true;`;

export const moodScript = ({ score, loved }: Pick<Stage3DProps, "score" | "loved">) => `window.closethMood&&window.closethMood(${score ?? null},${Boolean(loved)});true;`;

export function readMessage(data: unknown): StageMessage | null {
  if (typeof data !== "string" || !data.startsWith('{"closeth":true')) return null;
  try {
    return JSON.parse(data) as StageMessage;
  } catch {
    return null;
  }
}

/** Kledingstukken klaarleggen voor het podium. Leeg zolang nog niet alle uitsneden binnen zijn. */
export function usePieces(items: ClothingItem[], over?: string): StagePiece[] {
  const cut = items.filter((i) => i.cutout_path);
  const urls = useSignedUrls("wardrobe", cut.map((i) => i.cutout_path));
  if (cut.some((i) => !urls[i.cutout_path!])) return [];
  return cut.map((i) => ({
    id: i.id,
    key: `${i.cutout_path}/${i.fit_version ?? 0}`,
    url: urls[i.cutout_path!],
    meta: { category: i.category, subcategory: i.subcategory, name: i.name, pattern: i.pattern, materials: i.materials ?? [], over: i.id === over },
  }));
}
