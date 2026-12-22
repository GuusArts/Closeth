import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { colors, fonts, radius, space, type } from "@/lib/theme";
import type { useWeather } from "@/lib/weather";
import { Button } from "./Button";
import { Icon } from "./Icon";

interface Props {
  forecast: ReturnType<typeof useWeather>;
  /** Zelf ingevuld weer; gaat voor op de voorspelling. */
  value: string;
  onChange: (text: string) => void;
}

/** Het weer van vandaag in jouw plaats, of zelf invullen. */
export function WeatherField({ forecast: f, value, onChange }: Props) {
  const [changing, setChanging] = useState(false);
  const [name, setName] = useState("");
  const asking = changing || (!f.place && !f.loading);

  async function search() {
    if (!name.trim()) return;
    await f.setPlace(name);
    setChanging(false);
  }

  return (
    <View style={{ gap: space.md }}>
      {f.weather && f.place && (
        <View style={styles.card}>
          <Text style={styles.temp}>{f.weather.feels}°</Text>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={type.bodyMedium}>
              {f.weather.sky.charAt(0).toUpperCase() + f.weather.sky.slice(1)}, {f.weather.low} tot {f.weather.high} graden
            </Text>
            <Pressable accessibilityRole="button" hitSlop={12} onPress={() => setChanging(!changing)}>
              <Text style={styles.link}>{f.place.name}, wijzig</Text>
            </Pressable>
          </View>
          <Icon name={f.weather.wet ? "rain" : "weather"} size={30} color={colors.primary} weight="regular" />
        </View>
      )}
      {f.loading && <ActivityIndicator color={colors.ink} style={{ alignSelf: "flex-start" }} />}
      {asking && (
        <View style={styles.search}>
          <TextInput
            style={[styles.input, { flex: 1, minWidth: 0 }]}
            value={name}
            onChangeText={setName}
            onSubmitEditing={search}
            returnKeyType="search"
            placeholder="Je woonplaats, voor het weer"
            placeholderTextColor={colors.muted}
            accessibilityLabel="Woonplaats"
          />
          <Button label="Zoek" variant="secondary" onPress={search} disabled={!name.trim() || f.loading} />
        </View>
      )}
      {f.error && <Text style={[type.small, { color: colors.danger }]}>{f.error}</Text>}
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={onChange}
        placeholder={f.weather ? "Of voor een ander moment, bijv. 25 graden en zon" : "Of vul zelf in, bijv. 12 graden en regen"}
        placeholderTextColor={colors.muted}
        accessibilityLabel="Weer"
      />
      {f.weather && <Text style={type.small}>Weergegevens: Open-Meteo.com (CC BY 4.0)</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: "row", alignItems: "center", gap: space.lg, padding: space.lg, borderRadius: radius.card, backgroundColor: colors.primarySoft },
  temp: { fontFamily: fonts.display, fontSize: 44, lineHeight: 48, letterSpacing: -2, color: colors.primary },
  link: { ...type.eyebrow, color: colors.primary, textDecorationLine: "underline" },
  search: { flexDirection: "row", gap: space.sm },
  input: {
    minHeight: 50,
    borderRadius: radius.input,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    paddingHorizontal: space.lg,
    fontFamily: fonts.body,
    fontSize: 15,
    color: colors.ink,
  },
});
