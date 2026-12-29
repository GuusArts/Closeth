// Zorgt dat stukken op de laatste manier zijn bekeken voor we ze beoordelen.
//
// Het bekijken zelf doet classify-item. Zo hoeft wie alleen een outfit wil de netwerken voor foto's (13 MB) niet te laden:
// dat scheelt bij elke koude start een seconde wachten.
import { call } from "../call.ts";
import { type FitItem, sameModel } from "./score.ts";

/** Een foto kost een halve seconde rekentijd, of een hele als er meer stukken op staan. Een tegelijk: de grens is twee seconden, en die tijd kan optellen over verzoeken. */
export const PER_REQUEST = 1;

type Item = FitItem & { id: string; image_path: string | null };

/** Laat deze stukken opnieuw bekijken en werkt ze bij. Geeft terug hoeveel er nog moeten in een volgend verzoek. */
export async function renew(auth: string, items: Item[], limit = PER_REQUEST): Promise<number> {
  for (const item of items.slice(0, limit)) {
    const { seen } = await call<{ seen: Partial<FitItem> }>("classify-item", auth, { item_id: item.id, refresh: true }, { tries: 2, sorry: "De foto bekijken lukte niet. Probeer het zo nog eens" });
    Object.assign(item, seen);
  }
  return Math.max(0, items.length - limit);
}

/** Vult aan wat we nodig hebben om te oordelen. Een oude uitsnede mag blijven hangen: daar hoef je nu niet op te wachten. */
export const ensureVectors = (auth: string, items: Item[]): Promise<number> => renew(auth, items.filter((i) => i.image_path && !sameModel(i)));
