import { useEffect, useState } from "react";
import { errorMessage, rateOutfit, type FitFeedback } from "./api";
import { useWardrobeChanges } from "./changes";
import { localDay } from "./daily";
import { keep, kept } from "./keep";

interface FitState {
  feedback?: FitFeedback;
  error?: string;
  loading: boolean;
  /** Het vorige oordeel, om te laten staan zolang het nieuwe er nog niet is. */
  previous?: FitFeedback;
}

const keyOf = (ids: string[]) => [...ids].sort().join(",");
/** Oordelen die we al hebben; dan staat de score er meteen. De laatste van vandaag weet de app na het openen nog. */
const LAST = 24;
let map: Map<string, FitFeedback> | undefined;
function known() {
  if (map) return map;
  const before = kept<{ day: string; list: [string, FitFeedback][] }>("oordelen");
  return (map = new Map(before?.day === localDay() ? before.list : []));
}
function know(key: string, feedback: FitFeedback) {
  known().set(key, feedback);
  keep("oordelen", { day: localDay(), list: [...known()].slice(-LAST) });
}
export const rememberFit = (ids: string[], feedback: FitFeedback) => know(keyOf(ids), feedback);
const forget = () => {
  known().clear();
  keep("oordelen", null);
};

/** Vraagt het oordeel van het pasmodel op zodra de keuze even stil ligt. */
export function useFit(itemIds: string[], outfitId?: string): FitState {
  const key = keyOf(itemIds);
  const enough = itemIds.length >= 2;
  const [state, setState] = useState<{ key: string; feedback?: FitFeedback; error?: string }>({ key: "" });
  // Een nieuwe uitsnede of een nieuw stuk verandert ook wat er bij past.
  useWardrobeChanges(forget);

  useEffect(() => {
    if (!enough) return;
    let cancelled = false;
    const hit = outfitId ? undefined : known().get(key);
    const timer = setTimeout(async () => {
      if (hit) return setState({ key, feedback: hit });
      try {
        const feedback = await rateOutfit(outfitId ? { outfit_id: outfitId } : { item_ids: key.split(",") }, () => cancelled);
        if (feedback) know(key, feedback);
        if (!cancelled && feedback) setState({ key, feedback });
      } catch (err) {
        if (!cancelled) setState({ key, error: errorMessage(err) });
      }
    }, hit ? 0 : 260);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [key, enough, outfitId]);

  if (!enough) return { loading: false };
  return state.key === key ? { ...state, loading: false } : { loading: true, previous: state.feedback };
}
