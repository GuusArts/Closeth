import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { click } from "@/lib/feel";
import { colors, PAGE, radius, space, type } from "@/lib/theme";
import { OCCASIONS, type Occasion, type useToday } from "@/lib/today";
import { Icon } from "./Icon";
import { Sheet } from "./Sheet";
import { WeatherField } from "./WeatherField";

/** Waar ga je heen, en wat voor weer is het? Een tik is genoeg; het rek kiest er meteen iets bij. */
export function TodaySheet({ open, onClose, today, onChoose }: { open: boolean; onClose: () => void; today: ReturnType<typeof useToday>; onChoose: (o: Occasion) => void }) {
  const { width } = useWindowDimensions();
  const cell = (width - PAGE * 2 - space.sm * 2) / 3;
  return (
    <Sheet open={open} onClose={onClose}>
      <Text style={type.display} accessibilityRole="header">
        Waar ga je heen?
      </Text>
      <View style={styles.grid}>
        {OCCASIONS.map((o) => {
          const on = o.key === today.occasion;
          return (
            <Pressable
              key={o.key}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => {
                click();
                onChoose(o.key);
              }}
              style={({ pressed }) => [styles.cell, { width: cell }, on && styles.on, pressed && { transform: [{ scale: 0.96 }] }]}
            >
              <Icon name={o.icon} size={28} color={on ? colors.onInk : colors.ink} weight="regular" />
              <Text style={[type.h3, on && { color: colors.onInk }]}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <WeatherField forecast={today.forecast} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  cell: { height: 92, borderRadius: radius.input, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center", gap: 6 },
  on: { backgroundColor: colors.primary },
});
