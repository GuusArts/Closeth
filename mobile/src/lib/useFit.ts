import { useEffect, useState } from "react";
import { errorMessage, rateOutfit, type FitFeedback } from "./api";
import { useWardrobeChanges } from "./changes";

interface FitState {
  feedback?: FitFeedback;
  error?: string;
  loading: boolean;
  /** Het vorige oordeel, om te laten staan zolang het nieuwe er nog niet is. */
  previous?: FitFeedback;
}

const keyOf = (ids: string[]) => [...ids].sort().join(",");
/** Oordelen die we al hebben; dan staat de score er meteen. */
const known = new Map<string, FitFeedback>();
export const rememberFit = (ids: string[], feedback: FitFeedback) => known.set(keyOf(ids), feedback);
const forget = () => known.clear();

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
    const hit = outfitId ? undefined : known.get(key);
    const timer = setTimeout(async () => {
      if (hit) return setState({ key, feedback: hit });
      try {
        const feedback = await rateOutfit(outfitId ? { outfit_id: outfitId } : { item_ids: key.split(",") }, () => cancelled);
        if (feedback) known.set(key, feedback);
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
