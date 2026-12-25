import { Text, View } from "react-native";
import { answer, useAsked } from "@/lib/alert.web";
import { space, type } from "@/lib/theme";
import { Button } from "./Button";
import { Sheet } from "./Sheet";

/** Tekent meldingen en vragen in de browser, als lade van onderen. */
export function AlertHost() {
  const asked = useAsked();
  if (!asked) return null;
  const cancel = asked.buttons.find((b) => b.style === "cancel");
  const rest = asked.buttons.filter((b) => b !== cancel);
  return (
    <Sheet open={asked.open} onClose={() => answer(asked, cancel)}>
      <View accessibilityRole="alert" style={{ gap: space.sm }}>
        <Text style={type.display}>{asked.title}</Text>
        {asked.message ? <Text style={type.body}>{asked.message}</Text> : null}
      </View>
      <View style={{ gap: space.sm }}>
        {rest.map((b, i) => (
          <Button key={b.text} label={b.text ?? "Oké"} variant={b.style === "destructive" ? "danger" : i === 0 ? "primary" : "secondary"} onPress={() => answer(asked, b)} />
        ))}
        {cancel && <Button label={cancel.text ?? "Annuleren"} variant="ghost" onPress={() => answer(asked, cancel)} />}
      </View>
    </Sheet>
  );
}
