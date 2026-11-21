import { useSafeAreaInsets } from "react-native-safe-area-context";
import { TAB_BAR, space } from "./theme";

/** Ruimte onderaan tab-schermen zodat inhoud niet achter de zwevende tabbalk valt. */
export function useTabBarSpace(): number {
  const insets = useSafeAreaInsets();
  return insets.bottom + TAB_BAR.gap + TAB_BAR.height + space.xl;
}

/** Afstand van de onderkant voor elementen die boven de tabbalk zweven (FAB). */
export function useAboveTabBar(): number {
  const insets = useSafeAreaInsets();
  return insets.bottom + TAB_BAR.gap + TAB_BAR.height + space.lg;
}
