// Trillingen: klein en alleen als er echt iets op zijn plek valt.
import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

const run = (go: () => Promise<void>) => {
  // Geen trilmotor is geen fout.
  if (Platform.OS !== "web") go().catch(() => undefined);
};

/** Een stuk klikt langs, als een kraaltje. */
export const tick = () => run(() => Haptics.selectionAsync());
/** Iets haakt vast: een speld, een knoop, de sluiter. */
export const click = () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
/** Gelukt: opgehangen of bewaard. */
export const done = () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
