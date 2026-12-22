import { useEffect, useState } from "react";
import { errorMessage, rateOutfit, type FitFeedback } from "./api";

interface FitState {
  feedback?: FitFeedback;
  error?: string;
  loading: boolean;
}

/** Vraagt het oordeel van het pasmodel op zodra de keuze even stil ligt. */
export function useFit(itemIds: string[], outfitId?: string): FitState {
  const key = [...itemIds].sort().join(",");
  const enough = itemIds.length >= 2;
  const [state, setState] = useState<{ key: string; feedback?: FitFeedback; error?: string }>({ key: "" });

  useEffect(() => {
    if (!enough) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const feedback = await rateOutfit(outfitId ? { outfit_id: outfitId } : { item_ids: key.split(",") }, () => cancelled);
        if (!cancelled && feedback) setState({ key, feedback });
      } catch (err) {
        if (!cancelled) setState({ key, error: errorMessage(err) });
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [key, enough, outfitId]);

  if (!enough) return { loading: false };
  return state.key === key ? { ...state, loading: false } : { loading: true };
}
