// Het weer van vandaag en morgen, rechtstreeks vanaf de telefoon bij Open-Meteo (gratis, zonder sleutel).
// We vragen om een plaatsnaam in plaats van je locatie: dan is er geen toestemming nodig.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useState } from "react";
import { localDay } from "./daily";

export interface Place { name: string; lat: number; lon: number }
export interface Weather {
  /** Hoe het overdag gemiddeld aanvoelt, in graden. */
  feels: number;
  low: number;
  high: number;
  /** Leesbaar, bv. "regen" of "half bewolkt". */
  sky: string;
  wet: boolean;
}

const PLACE_KEY = "weer.plaats";
const CACHE_KEY = "weer.dagen";
const TIMEOUT = 8000;

async function getJson<T>(url: string): Promise<T> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), TIMEOUT);
  try {
    const res = await fetch(url, { signal: stop.signal });
    if (!res.ok) throw new Error(`weer ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

/** WMO-weercodes, zoals Open-Meteo ze geeft. */
function skyOf(code: number): string {
  if (code === 0) return "zonnig";
  if (code <= 2) return "half bewolkt";
  if (code === 3) return "bewolkt";
  if (code <= 48) return "mist";
  if (code <= 57) return "motregen";
  if (code <= 67) return "regen";
  if (code <= 77) return "sneeuw";
  if (code <= 82) return "buien";
  if (code <= 86) return "sneeuwbuien";
  return "onweer";
}

export async function findPlace(name: string): Promise<Place | undefined> {
  const { results } = await getJson<{ results?: { name: string; latitude: number; longitude: number }[] }>(
    `https://geocoding-api.open-meteo.com/v1/search?count=1&language=nl&name=${encodeURIComponent(name)}`,
  );
  const r = results?.[0];
  // Op een kilometer nauwkeurig is genoeg voor het weer.
  return r && { name: r.name, lat: Math.round(r.latitude * 100) / 100, lon: Math.round(r.longitude * 100) / 100 };
}

/** Vandaag en morgen. */
async function fetchWeather(p: Place): Promise<Weather[]> {
  const { hourly, daily } = await getJson<{
    hourly: { apparent_temperature: number[] };
    daily: { weather_code: number[]; temperature_2m_min: number[]; temperature_2m_max: number[]; precipitation_sum: number[] };
  }>(
    `https://api.open-meteo.com/v1/forecast?latitude=${p.lat}&longitude=${p.lon}&timezone=auto&forecast_days=2` +
      "&hourly=apparent_temperature&daily=weather_code,temperature_2m_min,temperature_2m_max,precipitation_sum",
  );
  // Overdag, van 8 tot 20 uur: de nacht doet er voor je kleren niet toe.
  const days = daily.weather_code.flatMap((code, n): Weather[] => {
    const hours = hourly.apparent_temperature.slice(n * 24 + 8, n * 24 + 21).filter((v) => typeof v === "number");
    if (hours.length === 0) return [];
    return [{
      feels: Math.round(hours.reduce((a, b) => a + b, 0) / hours.length),
      low: Math.round(daily.temperature_2m_min[n]),
      high: Math.round(daily.temperature_2m_max[n]),
      sky: skyOf(code),
      wet: daily.precipitation_sum[n] >= 1,
    }];
  });
  if (days.length === 0) throw new Error("geen weergegevens");
  return days;
}

interface State { place?: Place; days?: Weather[]; error?: string; loading: boolean }

/** Start en het rek laten allebei het weer zien: zet je op de een je plaats, dan weet de ander het ook. */
const others = new Set<(place: Place) => void>();

/** Weer van vandaag en morgen voor de bewaarde plaats; een uur lang uit het geheugen. */
export function useWeather() {
  const [state, setState] = useState<State>({ loading: true });

  const load = useCallback(async (place: Place) => {
    setState({ place, loading: true });
    const key = `${localDay()} ${place.lat} ${place.lon}`;
    try {
      const cached = JSON.parse((await AsyncStorage.getItem(CACHE_KEY)) ?? "null") as { key: string; at: number; days: Weather[] } | null;
      if (cached?.key === key && Date.now() - cached.at < 3_600_000) return setState({ place, days: cached.days, loading: false });
      const days = await fetchWeather(place);
      setState({ place, days, loading: false });
      await AsyncStorage.setItem(CACHE_KEY, JSON.stringify({ key, at: Date.now(), days }));
    } catch {
      setState({ place, loading: false, error: "Het weer ophalen lukt nu niet. Closeth gaat uit van het seizoen." });
    }
  }, []);

  useEffect(() => {
    AsyncStorage.getItem(PLACE_KEY)
      .then((v) => (v ? load(JSON.parse(v) as Place) : setState({ loading: false })))
      .catch(() => setState({ loading: false }));
    others.add(load);
    return () => {
      others.delete(load);
    };
  }, [load]);

  const setPlace = useCallback(
    async (name: string) => {
      setState((s) => ({ ...s, loading: true, error: undefined }));
      try {
        const place = await findPlace(name.trim());
        if (!place) return setState((s) => ({ ...s, loading: false, error: `Geen plaats gevonden met de naam ${name.trim()}.` }));
        await AsyncStorage.setItem(PLACE_KEY, JSON.stringify(place));
        await load(place);
        others.forEach((tell) => tell !== load && tell(place));
      } catch {
        setState((s) => ({ ...s, loading: false, error: "Zoeken lukt nu niet. Probeer het straks nog eens." }));
      }
    },
    [load],
  );

  return { ...state, setPlace };
}
