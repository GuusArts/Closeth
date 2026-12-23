import { useSafeAreaInsets } from "react-native-safe-area-context";
import { TAB_BAR, space } from "./theme";

/** Ruimte onderaan tab-schermen, zodat niets achter de tabbalk valt. */
export function useTabBarSpace(): number {
  return useSafeAreaInsets().bottom + TAB_BAR.height + space.xl;
}
