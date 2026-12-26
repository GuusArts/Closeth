// Zou je dit kopen? Het oordeel over stukken op proef, gemeten aan wat je al hebt.
import { useCallback, useEffect, useRef, useState } from "react";
import { errorMessage, type Judged, judgeItems } from "./api";
import { useWardrobeChanges } from "./changes";
import { currentSeason } from "./taxonomy";

export type Mood = "yes" | "maybe" | "no" | "twin" | "early";
export interface Opinion {
  mood: Mood;
  title: string;
  text: string;
  score?: number;
}

const lower = (s: string) => s[0].toLowerCase() + s.slice(1);

/** Het oordeel in gewone taal. */
export function opinion(j: Judged): Opinion {
  const score = j.outfits[0]?.score ?? undefined, best = score ?? 0, share = j.of ? j.goes / j.of : 0;
  const twin = j.twin && `Lijkt op je ${lower(j.twin.name)}.`;
  // Met een of twee stukken om naast te leggen zegt een aantal nog niets.
  if (j.of < 2) return { mood: twin ? "twin" : "early", title: twin ? "Heb je al zoiets" : "Nog even wachten", text: twin || "Hang eerst wat eigen kleren op, dan zeg ik of dit erbij past.", score };
  const goes = j.goes === 0 ? `Gaat met niets uit je kast echt goed samen.` : j.goes === j.of ? `Gaat samen met alle ${j.of} stukken die erbij kunnen.` : `Gaat samen met ${j.goes} van de ${j.of} stukken die erbij kunnen.`;
  if (twin) return { mood: "twin", title: "Heb je al zoiets", text: `${twin} ${goes}`, score };
  if (share >= 0.5 && best >= 60) return { mood: "yes", title: "Doen", text: goes, score };
  if (share < 0.2 || best < 45) return { mood: "no", title: "Laat maar hangen", text: goes, score };
  return { mood: "maybe", title: "Twijfel", text: goes, score };
}

/** Welke van deze is de beste koop? Alleen als er iets te kiezen valt. */
export function bestBuy(list: Judged[]): string | undefined {
  if (list.length < 2) return undefined;
  const worth = (j: Judged) => (j.outfits[0]?.score ?? 0) + (j.of ? j.goes / j.of : 0) * 60;
  const good = list.filter((j) => opinion(j).mood === "yes").sort((a, b) => worth(b) - worth(a));
  return good[0]?.id;
}

const PER = 4;
/** Blijft bestaan zolang de app open is, zodat een oordeel er meteen staat als je terugkomt. */
const known = new Map<string, Judged>();
let stale = new Set<string>();

/** Haalt de oordelen op. Verandert je kast, dan rekenen we opnieuw en blijft het oude zolang staan. */
export function useVerdicts(ids: string[]) {
  const key = ids.join(",");
  const [, show] = useState(0);
  const [error, setError] = useState<string>();
  const [round, setRound] = useState(0);
  const asked = useRef(new Set<string>());
  useWardrobeChanges(
    useCallback(() => {
      stale = new Set(known.keys());
      asked.current.clear();
      setRound((n) => n + 1);
    }, []),
  );
  useEffect(() => {
    // Even wachten: vaak verandert er meer tegelijk.
    const timer = setTimeout(async () => {
      const todo = key.split(",").filter((id) => id && (!known.has(id) || stale.has(id)) && !asked.current.has(id));
      todo.forEach((id) => asked.current.add(id));
      try {
        for (let i = 0; i < todo.length; i += PER) {
          for (const j of await judgeItems(todo.slice(i, i + PER), currentSeason())) {
            known.set(j.id, j);
            stale.delete(j.id);
          }
          show((n) => n + 1);
        }
        setError(undefined);
      } catch (err) {
        todo.forEach((id) => asked.current.delete(id));
        setError(errorMessage(err));
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [key, round]);
  return { of: (id: string) => known.get(id), error, retry: () => setRound((n) => n + 1) };
}
