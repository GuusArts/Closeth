// Een ander scherm vraagt het rek om iets op te hangen: een stuk om omheen te kiezen, of een hele outfit.
import { router } from "expo-router";
import { useSyncExternalStore } from "react";
import type { ClothingItem } from "./types";

export interface RackRequest {
  items: ClothingItem[];
  /** true: speld ze vast en bedenk de rest eromheen. */
  build: boolean;
}

let waiting: RackRequest | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());

export function hangOnRack(items: ClothingItem[], build = false) {
  waiting = { items, build };
  tell();
  // Vanaf elk scherm en elk tabblad naar het rek: eerst terug naar de balk onderin, dan naar Vandaag.
  if (router.canDismiss()) router.dismissAll();
  router.navigate("/");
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
