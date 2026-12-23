// Winkels om in te bladeren en ideeën voor wat er nog mist.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useState } from "react";
import { errorMessage, shopIdeas, type ShopIdea } from "./api";
import { currentSeason, SEASON_LABELS } from "./taxonomy";

/** Winkels die je in de app opent. Alles met een productpagina werkt; dit zijn snelkoppelingen. */
export const SHOPS = [
  { name: "Zalando", url: "https://www.zalando.nl/" },
  { name: "Vinted", url: "https://www.vinted.nl/" },
  { name: "Zara", url: "https://www.zara.com/nl/" },
  { name: "H&M", url: "https://www2.hm.com/nl_nl/" },
  { name: "Uniqlo", url: "https://www.uniqlo.com/nl/nl/" },
  { name: "Weekday", url: "https://www.weekday.com/en-nl/" },
  { name: "ASOS", url: "https://www.asos.com/nl/" },
  { name: "Wehkamp", url: "https://www.wehkamp.nl/" },
] as const;

const KEY = "winkel.ideeen", WEEK = 7 * 24 * 3600 * 1000;

/** Een handvol ideeën die je kast aanvullen; ze blijven een week staan zodat het rustig blijft. */
export function useIdeas(enabled: boolean) {
  const [ideas, setIdeas] = useState<ShopIdea[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await shopIdeas({ season: SEASON_LABELS[currentSeason()], count: 5 });
      setIdeas(res.ideas);
      await AsyncStorage.setItem(KEY, JSON.stringify({ at: Date.now(), ideas: res.ideas }));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    (async () => {
      const kept = await AsyncStorage.getItem(KEY).catch(() => null);
      if (cancelled) return;
      try {
        const { at, ideas: list } = JSON.parse(kept ?? "") as { at: number; ideas: ShopIdea[] };
        if (Date.now() - at < WEEK && list.length) return setIdeas(list);
      } catch {
        // Nog niets bewaard.
      }
      refresh();
    })();
    return () => {
      cancelled = true;
    };
  }, [enabled, refresh]);

  return { ideas, loading, error, refresh };
}
