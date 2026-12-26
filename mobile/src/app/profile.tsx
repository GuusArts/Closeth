import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Button } from "@/components/Button";
import { Icon, type IconName } from "@/components/Icon";
import { Screen } from "@/components/Screen";
import { SectionHeader } from "@/components/SectionHeader";
import { Sheet } from "@/components/Sheet";
import { WeatherField } from "@/components/WeatherField";
import { Alert } from "@/lib/alert";
import { errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { tryOnsUsedToday, useItems, useOutfits, useProfile } from "@/lib/data";
import { done } from "@/lib/feel";
import { supabase } from "@/lib/supabase";
import { colors, fonts, radius, space, type } from "@/lib/theme";
import { useWeather } from "@/lib/weather";

const MIN = 8;

/** Alles wat over jou gaat en niet over kleren: je foto, je plaats en je account. */
export default function Profile() {
  const { session } = useAuth();
  const { data: profile } = useProfile();
  const { data: items } = useItems();
  const { data: outfits } = useOutfits();
  const forecast = useWeather();
  const [used, setUsed] = useState(0);
  const [changing, setChanging] = useState(false);

  useFocusEffect(
    useCallback(() => {
      tryOnsUsedToday().then(setUsed);
    }, []),
  );
  const left = Math.max(0, (profile?.daily_tryon_limit ?? 5) - used);

  function leave() {
    Alert.alert("Uitloggen?", "Je kast blijft bewaard. Je hebt je wachtwoord nodig om weer binnen te komen.", [
      { text: "Annuleren", style: "cancel" },
      { text: "Uitloggen", style: "destructive", onPress: () => supabase.auth.signOut() },
    ]);
  }

  return (
    <Screen edges={["bottom"]}>
      <View style={styles.stats}>
        <Stat label={items.length === 1 ? "Kledingstuk" : "Kledingstukken"} value={items.length} onPress={() => router.navigate("/closet")} />
        <Stat label={outfits.length === 1 ? "Outfit" : "Outfits"} value={outfits.length} onPress={() => router.navigate("/outfits")} />
      </View>

      <SectionHeader title="Het weer bij jou" />
      <WeatherField forecast={forecast} />

      <SectionHeader title="Jouw foto" />
      <View style={styles.list}>
        <Row icon="tryon" label="Passen op je foto" value={profile?.default_photo_path ? `nog ${left} vandaag` : "nog geen foto"} onPress={() => router.push("/tryon")} />
      </View>

      <SectionHeader title="Je account" />
      <View style={styles.list}>
        <Row icon="password" label="Wachtwoord wijzigen" onPress={() => setChanging(true)} />
        <Row icon="signOut" label="Uitloggen" onPress={leave} />
      </View>
      <Text style={[type.small, { marginTop: space.md }]}>Ingelogd als {session?.user.email}</Text>
      <Sheet open={changing} onClose={() => setChanging(false)}>
        <NewPassword key={String(changing)} onDone={() => setChanging(false)} />
      </Sheet>
    </Screen>
  );
}

function NewPassword({ onDone }: { onDone: () => void }) {
  const [value, setValue] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: value });
      if (error) throw error;
      done();
      onDone();
      Alert.alert("Gewijzigd", "Vanaf nu log je in met je nieuwe wachtwoord.");
    } catch (err) {
      Alert.alert("Wijzigen mislukt", errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Text style={type.display} accessibilityRole="header">
        Nieuw wachtwoord
      </Text>
      <View style={styles.field}>
        <TextInput
          value={value}
          onChangeText={setValue}
          placeholder={`Minstens ${MIN} tekens`}
          placeholderTextColor={colors.muted}
          secureTextEntry={!show}
          autoCapitalize="none"
          autoComplete="new-password"
          textContentType="newPassword"
          accessibilityLabel="Nieuw wachtwoord"
          onSubmitEditing={() => value.length >= MIN && save()}
          style={styles.input}
        />
        <Pressable accessibilityRole="button" onPress={() => setShow(!show)} hitSlop={12}>
          <Text style={styles.link}>{show ? "Verberg" : "Toon"}</Text>
        </Pressable>
      </View>
      <Button label="Opslaan" onPress={save} loading={busy} disabled={value.length < MIN} />
    </>
  );
}

const Stat = ({ label, value, onPress }: { label: string; value: number; onPress: () => void }) => (
  <Pressable accessibilityRole="button" accessibilityLabel={`${value} ${label}, bekijk`} onPress={onPress} style={({ pressed }) => [styles.stat, pressed && { transform: [{ scale: 0.98 }] }]}>
    <Text style={styles.statValue}>{value}</Text>
    <Text style={type.small}>{label}</Text>
  </Pressable>
);

const Row = ({ icon, label, value, onPress }: { icon: IconName; label: string; value?: string; onPress: () => void }) => (
  <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}>
    <Icon name={icon} size={21} color={colors.ink} weight="regular" />
    <Text style={[type.bodyMedium, { flex: 1 }]}>{label}</Text>
    {value && <Text style={type.small}>{value}</Text>}
    <Icon name="forward" size={16} color={colors.muted} weight="bold" />
  </Pressable>
);

const styles = StyleSheet.create({
  stats: { flexDirection: "row", gap: space.md, marginTop: space.sm },
  stat: { flex: 1, padding: space.lg, borderRadius: radius.card, backgroundColor: colors.surface },
  statValue: { fontFamily: fonts.bodySemi, fontSize: 32, lineHeight: 38, letterSpacing: -0.9, color: colors.ink },
  list: { borderTopWidth: 1, borderColor: colors.line },
  row: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: space.md, borderBottomWidth: 1, borderColor: colors.line },
  field: { height: 56, flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: space.lg, borderRadius: radius.card, backgroundColor: colors.surface },
  input: { flex: 1, minWidth: 0, height: 52, fontFamily: fonts.bodyMedium, fontSize: 16, color: colors.ink },
  link: { ...type.small, color: colors.ink, textDecorationLine: "underline" },
});
