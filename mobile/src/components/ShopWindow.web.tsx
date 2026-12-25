import { StyleSheet, Text, View } from "react-native";
import { openOutside } from "@/lib/outside";
import { space, type } from "@/lib/theme";
import { Button } from "./Button";

/** Een browser mag geen andere winkel in zich laden; daar open je hem ernaast en plak je de link. */
export function ShopWindow({ url }: { url: string; onPage?: unknown; onLoading?: unknown; onBackable?: unknown }) {
  return (
    <View style={styles.root}>
      <Text style={type.display}>Bladeren in de winkel kan op je telefoon</Text>
      <Text style={type.body}>Hier in de browser open je de winkel in een nieuw tabblad. Kopieer de link van wat je leuk vindt en plak hem bij Winkel.</Text>
      <Button label="Open de winkel" icon="external" onPress={() => openOutside(url)} />
    </View>
  );
}

const styles = StyleSheet.create({ root: { flex: 1, padding: space.xl, gap: space.lg, justifyContent: "center" } });
