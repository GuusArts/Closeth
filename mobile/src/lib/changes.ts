// Laat schermen weten dat er iets in de kast veranderd is, ook als ze al open staan.
import { useEffect } from "react";

const listeners = new Set<() => void>();

export const wardrobeChanged = () => listeners.forEach((l) => l());

export function useWardrobeChanges(onChange: () => void) {
  useEffect(() => {
    listeners.add(onChange);
    return () => {
      listeners.delete(onChange);
    };
  }, [onChange]);
}
