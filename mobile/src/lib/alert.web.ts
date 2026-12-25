// In een browser doet Alert van React Native niets: een vraag als "Verwijderen?" zou nooit verschijnen.
// Hier komt hij in een lade van onderen, getekend door components/AlertHost.web.tsx.
import { useSyncExternalStore } from "react";
import type { AlertButton } from "react-native";

export interface Asked {
  title: string;
  message?: string;
  buttons: AlertButton[];
  open: boolean;
}

/** Zo lang schuift de lade dicht. */
const SLIDE_MS = 260;
let queue: Asked[] = [];
const listeners = new Set<() => void>();
function set(next: Asked[]) {
  queue = next;
  listeners.forEach((l) => l());
}

export const Alert = {
  alert(title: string, message?: string, buttons?: AlertButton[]) {
    set([...queue, { title, message, buttons: buttons?.length ? buttons : [{ text: "Oké" }], open: true }]);
  },
};

/** Sluit de vraag. De knop werkt meteen, want een browser opent de galerij alleen direct na een tik. */
export function answer(asked: Asked, button?: AlertButton) {
  if (!asked.open) return;
  set(queue.map((a) => (a === asked ? { ...a, open: false } : a)));
  setTimeout(() => set(queue.slice(1)), SLIDE_MS);
  button?.onPress?.();
}

export const useAsked = (): Asked | undefined =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => queue[0],
    () => undefined,
  );
