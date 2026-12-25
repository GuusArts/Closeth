import { useEffect, useState } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import { flatOf } from "@/lib/fabric";
import { useSignedUrls } from "@/lib/storage";
import type { ClothingItem } from "@/lib/types";

/** Wat de 3D-pagina terugmeldt (zie tailor/src/page.js). */
export type StageMessage =
  | { type: "ready" }
  | { type: "busy"; step: "photo" | "cut" | "sew" | "done"; id?: string }
  | { type: "done"; pieces: { id: string; sewn: boolean }[] }
  | { type: "tap"; key: string | null }
  /** De telefoon nam het tekengeheugen terug (bv. na een andere app): opnieuw beginnen. */
  | { type: "lost" }
  | { type: "fail"; text: string };

export interface StagePiece {
  id: string;
  key: string;
  url: string;
  meta: { category: string | null; subcategory: string | null; name: string | null; pattern: string | null; materials: string[]; fabric: string | null; over?: boolean };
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

/** Wat de pagina moet laten zien. */
export const orderOf = ({ pieces, open, inline, mate }: Pick<Stage3DProps, "pieces" | "open" | "inline" | "mate">) => ({ pieces, open: Boolean(open), inline: Boolean(inline), mate: Boolean(mate) });
export type StageOrder = ReturnType<typeof orderOf>;

/** Een signed URL wisselt; opnieuw naaien hoeft alleen als er een ander stuk is. */
export const signatureOf = ({ pieces, open }: Pick<Stage3DProps, "pieces" | "open">) => pieces.map((p) => p.key + (p.meta.over ? "+" : "")).join("|") + Boolean(open);

/** De 3D-pagina is 2 MB: die halen we pas op als je 3D echt opent, zodat de app zelf snel start. */
export function useTailorPage(onFail: () => void): string | undefined {
  const [page, setPage] = useState<string>();
  useEffect(() => {
    let gone = false;
    import("@/lib/tailor-page").then(
      (m) => !gone && setPage(m.TAILOR_PAGE),
      () => !gone && onFail(),
    );
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return page;
}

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
  // Aan het rek hangen de mouwen; om te naaien moeten ze wijd liggen.
  const urls = useSignedUrls("wardrobe", cut.map((i) => flatOf(i.cutout_path!)));
  if (cut.some((i) => !urls[flatOf(i.cutout_path!)])) return [];
  return cut.map((i) => ({
    id: i.id,
    key: `${i.cutout_path}/${i.fit_version ?? 0}`,
    url: urls[flatOf(i.cutout_path!)],
    meta: { category: i.category, subcategory: i.subcategory, name: i.name, pattern: i.pattern, materials: i.materials ?? [], fabric: i.fabric ?? null, over: i.id === over },
  }));
}
