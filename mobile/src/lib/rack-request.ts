// Een ander scherm vraagt het rek om iets op te hangen: een stuk om omheen te kiezen, of een hele outfit.
import { router } from "expo-router";
import { useSyncExternalStore } from "react";
import type { Day } from "./today";
import type { ClothingItem } from "./types";

export interface RackRequest {
  items: ClothingItem[];
  /** true: speld ze vast en bedenk de rest eromheen. */
  build: boolean;
  /** Laat zien wat er voor deze dag klaarligt, of kies er iets voor. */
  day?: Day;
  /** Open meteen de vraag wat je gaat doen. */
  ask?: boolean;
}

let waiting: RackRequest | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());

export const hangOnRack = (items: ClothingItem[], build = false) => openRack({ items, build });

export function openRack(request: Partial<RackRequest> = {}) {
  waiting = { items: [], build: false, ...request };
  tell();
  // Vanaf elk scherm en elk tabblad naar het rek: eerst terug naar de balk onderin, dan naar het rek.
  if (router.canDismiss()) router.dismissAll();
  router.navigate("/rek");
}

export function takeRackRequest() {
  waiting = null;
  tell();
}

export const useRackRequest = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => waiting,
    () => waiting,
  );

let now: string[] = [];
/** Wat er nu voor vandaag aan het rek hangt. Terug op Start hangt daar dan hetzelfde. */
export const noteRack = (ids: string[]) => {
  now = ids;
};
export const takeRack = () => {
  const ids = now;
  now = [];
  return ids;
};
