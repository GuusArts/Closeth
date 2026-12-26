// Voor welke dag je kiest, waar je heen gaat en wat je er zelf bij zei, samen met het weer: daar kiest het rek de kleren op uit.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useState } from "react";
import { AppState } from "react-native";
import type { IconName } from "@/components/Icon";
import type { Wish } from "./api";
import { matches, type Order, sayWant } from "./ask";
import { localDay, tomorrow } from "./daily";
import { currentSeason } from "./taxonomy";
import type { ClothingItem } from "./types";
import { useWeather, type Weather } from "./weather";

export const OCCASIONS = [
  { key: "gewoon", label: "Gewone dag", title: "Vandaag", icon: "casual" },
  { key: "werk", label: "Werk", title: "Naar je werk", icon: "work" },
  { key: "date", label: "Date", title: "Op een date", icon: "date" },
  { key: "feest", label: "Feest", title: "Naar een feest", icon: "party" },
  { key: "sport", label: "Sport", title: "Sporten", icon: "sport" },
  { key: "bruiloft", label: "Bruiloft", title: "Naar een bruiloft", icon: "wedding" },
] as const satisfies readonly { key: string; label: string; title: string; icon: IconName }[];
export type Occasion = (typeof OCCASIONS)[number]["key"];
export type Day = "vandaag" | "morgen";
/** Wat je zelf nog wilde: warmer, zonder zwart, met die trui. */
export type Asked = Pick<Order, "feel" | "temperature" | "wet" | "want" | "avoid">;

const KEY = "vandaag.gelegenheid";
/** Start en het rek hebben het over dezelfde dag: kies je op de een iets, dan weet de ander het ook. */
const others = new Set<() => void>();
export const dateOf = (day: Day) => (day === "morgen" ? tomorrow() : localDay());
/** Zonder weerbericht: hoe het in dit seizoen meestal aanvoelt. */
const USUAL = { winter: 4, spring: 12, summer: 21, autumn: 11 } as const;
/** Zoveel graden schelen "warmer" en "luchtiger". */
const SHIFT = 9;

/** Alles bij elkaar, in de vorm waarin het rek om een outfit vraagt. */
export function wishFor(occasion: Occasion, asked: Asked | undefined, weather: Weather | undefined, items: ClothingItem[]): Wish {
  const season = currentSeason();
  let temperature = asked?.temperature ?? weather?.feels;
  if (asked?.feel) temperature = (temperature ?? USUAL[season]) + (asked.feel === "warm" ? -SHIFT : SHIFT);
  const ids = (w: Order["want"][number]) => items.filter((i) => matches(w, i)).map((i) => i.id);
  const want = asked?.want.map(ids).filter((l) => l.length), avoid = asked?.avoid.flatMap(ids);
  return {
    occasion: occasion === "gewoon" ? undefined : occasion,
    // Zeg je zelf hoe warm het is, dan telt dat en niet de maand.
    season: asked?.temperature !== undefined || asked?.feel ? undefined : season,
    temperature,
    wet: asked?.wet ?? weather?.wet,
    ...(asked?.feel && { feel: asked.feel }),
    ...(want?.length && { want }),
    ...(avoid?.length && { avoid }),
  };
}

/** Wat je vroeg, in een paar woorden terug: "warm, zonder zwart, met groene trui". */
export function sayAsked(a: Asked | undefined): string {
  if (!a) return "";
  const list = (l: Order["want"]) => l.map(sayWant).join(" en ");
  return [
    a.temperature !== undefined ? `${a.temperature}°` : a.feel === "warm" ? "warm" : a.feel ? "luchtig" : "",
    a.wet && "tegen de regen",
    a.want.length > 0 && `met ${list(a.want)}`,
    a.avoid.length > 0 && `zonder ${list(a.avoid)}`,
  ].filter(Boolean).join(", ");
}

/** De datum van vandaag; schuift door zodra je de app op een nieuwe dag weer opent. */
export function useDate(): string {
  const [date, setDate] = useState(localDay);
  useEffect(() => {
    const listener = AppState.addEventListener("change", (state) => state === "active" && setDate(localDay()));
    return () => listener.remove();
  }, []);
  return date;
}

export function useToday() {
  const forecast = useWeather();
  const [day, setDay] = useState<Day>("vandaag");
  const [occasions, setOccasions] = useState<Partial<Record<Day, Occasion>>>({});
  const [asked, setAsked] = useState<Asked>();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const load = () =>
      AsyncStorage.getItem(KEY).then((v) => {
        // Per datum bewaard: een feest van gisteren zegt niets over vandaag, maar wat je voor morgen koos wel.
        const saved: Partial<Record<Day, Occasion>> = {};
        for (const part of (v ?? "").split(",")) {
          const [date, key] = part.split(" ");
          const when = date === localDay() ? "vandaag" : date === tomorrow() ? "morgen" : undefined;
          if (when && OCCASIONS.some((o) => o.key === key)) saved[when] = key as Occasion;
        }
        setOccasions(saved);
      });
    const again = () => void load().catch(() => undefined);
    load()
      .catch(() => undefined)
      .finally(() => setReady(true));
    others.add(again);
    return () => {
      others.delete(again);
    };
  }, []);

  const occasion = occasions[day] ?? "gewoon";
  /** Alles in een keer goed zetten; geeft terug wat er nu geldt. */
  const set = useCallback(
    (next: { day?: Day; occasion?: Occasion; asked?: Asked }) => {
      const when = next.day ?? day, all = next.occasion ? { ...occasions, [when]: next.occasion } : occasions;
      setDay(when);
      setAsked(next.asked);
      if (next.occasion) {
        setOccasions(all);
        const text = (Object.entries(all) as [Day, Occasion][]).map(([d, o]) => `${dateOf(d)} ${o}`).join(",");
        AsyncStorage.setItem(KEY, text)
          .then(() => others.forEach((tell) => tell()))
          .catch(() => undefined);
      }
      return { day: when, occasion: all[when] ?? "gewoon", weather: forecast.days?.[when === "morgen" ? 1 : 0], asked: next.asked };
    },
    [day, occasions, forecast.days],
  );

  const weather = forecast.days?.[day === "morgen" ? 1 : 0], about = OCCASIONS.find((o) => o.key === occasion)!;
  const title = day === "vandaag" ? about.title : occasion === "gewoon" ? "Morgen" : `Morgen, ${about.label.toLowerCase()}`;
  const sky = weather && weather.wet && !/regen|bui|sneeuw|onweer/.test(weather.sky) ? "wat regen" : weather?.sky;
  const said = sayAsked(asked), degrees = weather && `${weather.feels}° en ${sky}`;
  // Zonder plannen is de regel een vraag, zodat je weet dat je hier iets kunt zeggen.
  const line = said ? said.charAt(0).toUpperCase() + said.slice(1) : occasion === "gewoon" ? (degrees ? `${degrees}. Wat ga je doen?` : "Wat ga je doen?") : (degrees ?? "Tik om te wijzigen");
  return { day, occasion, asked, set, forecast, weather, sky, title, line, ready: ready && !forecast.loading };
}
