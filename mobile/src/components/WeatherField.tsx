import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { colors, fonts, radius, space, type } from "@/lib/theme";
import type { useWeather } from "@/lib/weather";
import { Button } from "./Button";
import { Icon } from "./Icon";

/** Het weer in jouw plaats, van vandaag of van morgen. */
export function WeatherField({ forecast: f, day = 0 }: { forecast: ReturnType<typeof useWeather>; day?: 0 | 1 }) {
  const weather = f.days?.[day];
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
      {weather && f.place && (
        <View style={styles.card}>
          <Text style={styles.temp}>{weather.feels}°</Text>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={type.bodyMedium}>
              {weather.sky.charAt(0).toUpperCase() + weather.sky.slice(1)}, {weather.low} tot {weather.high} graden
            </Text>
            <Pressable accessibilityRole="button" hitSlop={12} onPress={() => setChanging(!changing)}>
              <Text style={styles.link}>{f.place.name}, wijzig</Text>
            </Pressable>
          </View>
          <Icon name={weather.wet ? "rain" : "weather"} size={30} color={colors.ink} weight="regular" />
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
      {f.place && !weather && !f.loading && !changing && (
        <Pressable accessibilityRole="button" hitSlop={12} onPress={() => setChanging(true)} style={{ alignSelf: "flex-start" }}>
          <Text style={styles.link}>{f.place.name}, wijzig</Text>
        </Pressable>
      )}
      {weather && <Text style={type.small}>Weergegevens: Open-Meteo.com (CC BY 4.0)</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: "row", alignItems: "center", gap: space.lg, padding: space.lg, borderRadius: radius.card, backgroundColor: colors.surface },
  temp: { fontFamily: fonts.bodySemi, fontSize: 36, lineHeight: 42, letterSpacing: -1.2, color: colors.ink },
  link: { ...type.small, color: colors.ink, textDecorationLine: "underline" },
  search: { flexDirection: "row", gap: space.sm },
  input: {
    minHeight: 52,
    borderRadius: radius.card,
    backgroundColor: colors.surface,
    paddingHorizontal: space.lg,
    fontFamily: fonts.body,
    fontSize: 16,
    color: colors.ink,
  },
});
