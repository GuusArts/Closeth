import { type ErrorBoundaryProps, router } from "expo-router";
import { useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import { click } from "@/lib/feel";
import { colors, PAGE, space, type } from "@/lib/theme";
import { Button } from "./Button";
import { Hanger } from "./Hanger";

/** Een scherm dat niet lukt laat dit zien, en geen leeg vlak. Meestal is er dan geen bereik, zoals achter in een winkel. */
export function Oops({ error, retry }: ErrorBoundaryProps) {
  const missing = /Loading module|Requiring unknown module|fetch/i.test(error.message);
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);

  async function again() {
    click();
    if (Platform.OS !== "web") return retry();
    setBusy(true);
    try {
      // Alleen herladen als het internet er weer is: anders ben je de hele app kwijt.
      await fetch("/manifest.json", { cache: "no-store" });
      window.location.reload();
    } catch {
      setTried(true);
      setBusy(false);
    }
  }

  return (
    <View style={styles.root}>
      <Hanger width={92} />
      <Text style={[type.display, styles.center]} accessibilityRole="header">
        {missing ? "Even geen bereik" : "Dit ging mis"}
      </Text>
      <Text style={[type.body, styles.center, { color: colors.muted }]}>
        {tried ? "Nog steeds geen internet. De rest van de app kun je wel gebruiken." : missing ? "Dit scherm was nog niet geladen. Zodra je weer internet hebt, werkt het." : "Je kleren staan er nog gewoon. Probeer het nog een keer."}
      </Text>
      <View style={styles.ways}>
        <Button label="Probeer opnieuw" loading={busy} onPress={again} />
        <Button
          label="Terug"
          variant="secondary"
          onPress={() => {
            click();
            if (router.canGoBack()) router.back();
            else router.replace("/");
          }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: "center", justifyContent: "center", gap: space.md, padding: PAGE, backgroundColor: colors.bg },
  center: { textAlign: "center" },
  ways: { alignSelf: "stretch", gap: space.sm, marginTop: space.md },
});
