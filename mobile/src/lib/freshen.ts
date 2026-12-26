// Kijkt opnieuw naar foto's die nog niet, of door een oudere versie, zijn uitgeknipt. Stil op de achtergrond: zo wordt
// een stuk dat eerst verkeerd herkend was vanzelf goed. Schermen die openstaan, verversen mee.
import { useSyncExternalStore } from "react";
import { prepareItems } from "./api";
import { wardrobeChanged } from "./changes";

const listeners = new Set<() => void>();
let busy: Promise<void> | undefined, left = 0;

function tell(count: number) {
  left = count;
  listeners.forEach((l) => l());
}

async function run() {
  try {
    for (let round = 0; round < 60; round++) {
      const { pending, done } = await prepareItems();
      tell(pending);
      if (done > 0) wardrobeChanged();
      if (pending === 0) return;
    }
  } catch {
    // Niet erg: tot de volgende keer hangt de oude uitsnede of de gewone foto er.
    tell(0);
  }
}

/** Loopt er al een ronde, dan doet die het werk. */
export function freshen(): Promise<void> {
  busy ??= run().finally(() => {
    busy = undefined;
  });
  return busy;
}

/** Hoeveel stukken er nog aan de beurt komen. */
export function useFreshening(): number {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => left,
    () => 0,
  );
}
