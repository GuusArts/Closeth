// Waar je vandaag heen gaat, samen met het weer: daar kiest het rek de kleren op uit.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { IconName } from "@/components/Icon";
import type { Wish } from "./api";
import { localDay } from "./daily";
import { currentSeason } from "./taxonomy";
import { useWeather } from "./weather";

export const OCCASIONS = [
  { key: "gewoon", label: "Gewone dag", title: "Vandaag", icon: "casual" },
  { key: "werk", label: "Werk", title: "Naar je werk", icon: "work" },
  { key: "date", label: "Date", title: "Op een date", icon: "date" },
  { key: "feest", label: "Feest", title: "Naar een feest", icon: "party" },
  { key: "sport", label: "Sport", title: "Sporten", icon: "sport" },
  { key: "bruiloft", label: "Bruiloft", title: "Naar een bruiloft", icon: "wedding" },
] as const satisfies readonly { key: string; label: string; title: string; icon: IconName }[];
export type Occasion = (typeof OCCASIONS)[number]["key"];

const KEY = "vandaag.gelegenheid";

export function useToday() {
  const forecast = useWeather();
  const [occasion, setOccasion] = useState<Occasion>("gewoon");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((v) => {
        const [day, key] = (v ?? "").split(" ");
        // Een feest van gisteren zegt niets over vandaag.
        if (day === localDay() && OCCASIONS.some((o) => o.key === key)) setOccasion(key as Occasion);
      })
      .catch(() => undefined)
      .finally(() => setReady(true));
  }, []);

  const choose = useCallback((next: Occasion) => {
    setOccasion(next);
    AsyncStorage.setItem(KEY, `${localDay()} ${next}`).catch(() => undefined);
  }, []);

  const w = forecast.weather;
  const wish = useMemo<Wish>(
    () => ({ occasion: occasion === "gewoon" ? undefined : occasion, season: currentSeason(), temperature: w?.feels, wet: w?.wet }),
    [occasion, w?.feels, w?.wet],
  );
  const place = OCCASIONS.find((o) => o.key === occasion)!.title;
  // Kort genoeg voor twee regels: "Vandaag," en "8° en regen".
  const sky = w && w.wet && !/regen|bui|sneeuw|onweer/.test(w.sky) ? "wat regen" : w?.sky;
  const title = w ? `${place},\n${w.feels}° en ${sky}` : occasion === "gewoon" ? "Wat trek je\nvandaag aan?" : `${place},\nwat trek je aan?`;
  return { occasion, choose, forecast, wish, title, ready: ready && !forecast.loading };
}
