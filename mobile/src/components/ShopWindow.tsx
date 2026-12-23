import { useRef } from "react";
import { StyleSheet } from "react-native";
import { WebView } from "react-native-webview";
import { READ_PAGE } from "@/lib/product";
import { colors } from "@/lib/theme";

export interface ShopPage {
  html: string;
  url: string;
  big: string[];
}
interface Props {
  url: string;
  /** Wat er op de pagina staat, telkens als die verandert. */
  onPage: (page: ShopPage) => void;
  onLoading: (loading: boolean) => void;
  onBackable: (goBack: (() => void) | null) => void;
}

/** De winkel zelf, in de app. Je logt in en koopt daar zoals altijd; Closeth leest alleen wat er te koop is. */
export function ShopWindow({ url, onPage, onLoading, onBackable }: Props) {
  const web = useRef<WebView<object>>(null);
  // Winkels wisselen van pagina zonder opnieuw te laden, en vullen de gegevens dan pas even later in.
  const later = useRef<ReturnType<typeof setTimeout>[]>([]);
  const read = () => {
    later.current.forEach(clearTimeout);
    later.current = [300, 1500, 3500].map((ms) => setTimeout(() => web.current?.injectJavaScript(READ_PAGE), ms));
  };
  return (
    <WebView<object>
      ref={web}
      source={{ uri: url }}
      style={styles.web}
      originWhitelist={["https://*", "http://*"]}
      // Geen sprong naar de app van de winkel zelf, want daar kan Closeth niet meekijken.
      onShouldStartLoadWithRequest={(r) => /^(https?:|about:)/i.test(r.url)}
      setSupportMultipleWindows={false}
      allowsBackForwardNavigationGestures
      onLoadStart={() => onLoading(true)}
      onLoadEnd={() => {
        onLoading(false);
        read();
      }}
      onNavigationStateChange={(nav) => {
        onBackable(nav.canGoBack ? () => web.current?.goBack() : null);
        read();
      }}
      onMessage={(e) => {
        try {
          const page = JSON.parse(e.nativeEvent.data) as ShopPage;
          if (typeof page.html === "string" && typeof page.url === "string") onPage({ ...page, big: Array.isArray(page.big) ? page.big.filter((b) => typeof b === "string") : [] });
        } catch {
          // Een bericht van de winkel zelf; niet voor ons.
        }
      }}
    />
  );
}

const styles = StyleSheet.create({ web: { flex: 1, backgroundColor: colors.bg } });
