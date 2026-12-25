// De snelle ophanglade achter de plus in de tabbalk. Elk scherm kan hem openen, ook met een zoekopdracht erbij.
import { useSyncExternalStore } from "react";

interface Quick {
  open: boolean;
  /** Hier wordt meteen naar gezocht. */
  query?: string;
  /** Elke keer openen is een nieuwe lade. */
  turn: number;
}

let now: Quick = { open: false, turn: 0 };
const listeners = new Set<() => void>();

function set(next: Quick) {
  now = next;
  listeners.forEach((l) => l());
}
export const openQuick = (query?: string) => set({ open: true, query, turn: now.turn + 1 });
// De inhoud blijft staan terwijl de lade dichtschuift.
export const closeQuick = () => set({ ...now, open: false });

export const useQuick = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => now,
    () => now,
  );
