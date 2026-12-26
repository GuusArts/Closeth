import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { listen, type Order } from "@/lib/ask";
import { click } from "@/lib/feel";
import { colors, fonts, PAGE, radius, space, type } from "@/lib/theme";
import { type Day, OCCASIONS, type Occasion, sayAsked, type useToday } from "@/lib/today";
import { Icon } from "./Icon";
import { Segments } from "./Segments";
import { Sheet } from "./Sheet";
import { WeatherField } from "./WeatherField";

const DAYS = [{ key: "vandaag", label: "Vandaag" }, { key: "morgen", label: "Morgen" }] as const;

interface Props {
  open: boolean;
  onClose: () => void;
  today: ReturnType<typeof useToday>;
  onDay: (day: Day) => void;
  onChoose: (o: Occasion) => void;
  /** Wat je in eigen woorden zei. */
  onSay: (order: Order) => void;
  /** Vergeet wat je er zelf bij vroeg. */
  onForget: () => void;
}

/** Zeg wat je gaat doen, of tik het aan. Het rek kiest er meteen iets bij. */
export function TodaySheet({ open, onClose, today, onDay, onChoose, onSay, onForget }: Props) {
  const { width } = useWindowDimensions();
  const cell = (width - PAGE * 2 - space.sm * 2) / 3;
  return (
    <Sheet open={open} onClose={onClose}>
      <Text style={type.display} accessibilityRole="header">
        Wat ga je doen?
      </Text>
      <Say key={String(open)} onSay={onSay} />
      {sayAsked(today.asked) !== "" && (
        <Pressable accessibilityRole="button" accessibilityLabel={`Vergeet: ${sayAsked(today.asked)}`} onPress={onForget} style={({ pressed }) => [styles.asked, pressed && { opacity: 0.6 }]}>
          <Text style={[type.h3, { flexShrink: 1 }]} numberOfLines={1}>
            {sayAsked(today.asked)}
          </Text>
          <Icon name="close" size={15} color={colors.ink} weight="bold" />
        </Pressable>
      )}
      <Segments options={DAYS} value={today.day} onChange={onDay} />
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
              <Icon name={o.icon} size={24} color={on ? colors.onInk : colors.ink} weight="regular" />
              <Text style={[type.h3, on && { color: colors.onInk }]}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <WeatherField forecast={today.forecast} day={today.day === "morgen" ? 1 : 0} />
    </Sheet>
  );
}

/** Een zin in je eigen woorden. Inspreken kan ook, met de microfoon van je toetsenbord. */
function Say({ onSay }: { onSay: (order: Order) => void }) {
  const [text, setText] = useState("");
  const [lost, setLost] = useState(false);
  function send() {
    if (!text.trim()) return;
    const order = listen(text);
    if (!order.clear) return setLost(true);
    click();
    onSay(order);
  }
  return (
    <View style={{ gap: space.sm }}>
      <View style={styles.field}>
        <TextInput
          value={text}
          onChangeText={(t) => {
            setText(t);
            setLost(false);
          }}
          onSubmitEditing={send}
          placeholder="Morgen een feest, zonder zwart"
          placeholderTextColor={colors.muted}
          style={styles.input}
          accessibilityLabel="Zeg in je eigen woorden wat je zoekt of gaat doen"
          returnKeyType="go"
          autoCorrect={false}
        />
        {text.trim() !== "" && (
          <Animated.View entering={FadeIn.duration(140)}>
            <Pressable accessibilityRole="button" accessibilityLabel="Vraag het" onPress={send} hitSlop={8} style={({ pressed }) => [styles.send, pressed && { transform: [{ scale: 0.92 }] }]}>
              <Icon name="forward" size={18} color={colors.onInk} weight="bold" />
            </Pressable>
          </Animated.View>
        )}
      </View>
      {lost && (
        <Animated.Text entering={FadeIn.duration(180)} style={type.small}>
          Dat snap ik niet. Probeer: naar kantoor met mijn witte overhemd, iets warms, of: mijn jeans zit in de was.
        </Animated.Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { height: 56, flexDirection: "row", alignItems: "center", gap: space.sm, paddingLeft: space.lg, paddingRight: 8, borderRadius: radius.card, borderWidth: 1.5, borderColor: colors.ink, backgroundColor: colors.bg },
  // 16 punten of groter: anders zoomt een iPhone in zodra je begint te typen.
  input: { flex: 1, minWidth: 0, height: 52, fontFamily: fonts.bodyMedium, fontSize: 16, color: colors.ink },
  send: { width: 40, height: 40, borderRadius: radius.card, backgroundColor: colors.ink, alignItems: "center", justifyContent: "center" },
  asked: { alignSelf: "flex-start", maxWidth: "100%", height: 38, flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.lg, borderRadius: radius.round, backgroundColor: colors.surface },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  cell: { height: 78, borderRadius: radius.card, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center", gap: 6 },
  on: { backgroundColor: colors.ink },
});
