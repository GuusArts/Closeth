// De snelle ophanglade achter de plus in de tabbalk. Elk scherm kan hem openen, ook met een zoekopdracht erbij.
import { useSyncExternalStore } from "react";

/** kast: je hebt het al. shop: eerst kijken of het past, je blijft bij Shoppen. rek: een gat aan je rek vullen. */
export type Place = "kast" | "shop" | "rek";

export interface Grabbed {
  /** Hier wordt meteen naar gezocht; een link mag ook. */
  query?: string;
  /** Een foto om mee te zoeken. */
  photo?: string;
  /** Iets om te laten lezen, bijvoorbeeld dat plakken niet mag. */
  note?: string;
}

interface Quick extends Grabbed {
  open: boolean;
  place: Place;
  /** Elke keer openen is een nieuwe lade. */
  turn: number;
}

let now: Quick = { open: false, place: "kast", turn: 0 };
const listeners = new Set<() => void>();

function set(next: Quick) {
  now = next;
  listeners.forEach((l) => l());
}
export function openQuick(start: string | Grabbed = {}, place: Place = "kast") {
  set({ ...(typeof start === "string" ? { query: start } : start), open: true, place, turn: now.turn + 1 });
}
// De inhoud blijft staan terwijl de lade dichtschuift.
export const closeQuick = () => set({ ...now, open: false });

export const quickOpen = () => now.open;

export const useQuick = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => now,
    () => now,
  );
