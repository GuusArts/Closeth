import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, Text, View } from "react-native";
import { Button } from "@/components/Button";
import { Chip } from "@/components/Chip";
import { ChipRow } from "@/components/ChipRow";
import { ItemImage } from "@/components/ItemImage";
import { OutfitCollage } from "@/components/OutfitCollage";
import { Screen } from "@/components/Screen";
import { errorMessage, replaceBodyPhoto, tryOn, type PickSource } from "@/lib/api";
import { useUserId } from "@/lib/auth";
import { useOutfit, useProfile } from "@/lib/data";
import { colors, radius, space, type } from "@/lib/theme";
import { outfitItems } from "@/lib/types";

type State =
  | { kind: "idle" }
  | { kind: "running" }
  | { kind: "done"; url: string; skipped: number; note?: string }
  | { kind: "error"; message: string };

export default function TryOnOutfit() {
  const { outfitId } = useLocalSearchParams<{ outfitId: string }>();
  const userId = useUserId();
  const { data: outfit } = useOutfit(outfitId);
  const { data: profile, reload: reloadProfile } = useProfile();
  const [state, setState] = useState<State>({ kind: "idle" });
  const [showBefore, setShowBefore] = useState(false);
  const [uploading, setUploading] = useState(false);

  const photoPath = profile?.default_photo_path;
  const items = outfit ? outfitItems(outfit) : [];

  async function upload(source: PickSource) {
    setUploading(true);
    try {
      await replaceBodyPhoto(userId, source);
      await reloadProfile();
    } catch (err) {
      Alert.alert("Foto uploaden", errorMessage(err));
    } finally {
      setUploading(false);
    }
  }

  async function start() {
    setState({ kind: "running" });
    try {
      const res = await tryOn(outfitId);
      if (!res.result_url) throw new Error("Geen resultaat ontvangen");
      setState({ kind: "done", url: res.result_url, skipped: res.skipped, note: res.note });
      setShowBefore(false);
    } catch (err) {
      setState({ kind: "error", message: errorMessage(err) });
    }
  }

  if (!photoPath) {
    return (
      <Screen edges={["bottom"]}>
        <View style={styles.noPhoto}>
          <View style={styles.icon}>
            <Feather name="user" size={30} color={colors.accent} />
          </View>
          <Text style={[type.h2, styles.center]}>Eerst een foto van jezelf</Text>
          <Text style={[type.small, styles.center]}>
            Gebruik een foto van top tot teen, recht van voren, tegen een rustige achtergrond. Je foto blijft privé.
          </Text>
          <Button label="Maak een foto" icon="camera" size="lg" onPress={() => upload("camera")} loading={uploading} style={styles.stretch} />
          <Button label="Kies uit galerij" icon="image" variant="secondary" onPress={() => upload("library")} disabled={uploading} style={styles.stretch} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen edges={["bottom"]}>
      <View style={styles.stage}>
        {state.kind === "done" && !showBefore ? (
          <Image source={{ uri: state.url }} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityLabel="Jij in deze outfit" />
        ) : (
          <ItemImage path={photoPath} bucket="photos" style={StyleSheet.absoluteFill} accessibilityLabel="Je pasfoto" />
        )}
        {state.kind === "running" && (
          <View style={styles.overlay}>
            <ActivityIndicator size="large" color={colors.onAccent} />
            <Text style={styles.overlayTitle}>Outfit wordt aangepast…</Text>
            <Text style={styles.overlayText}>Elk kledingstuk wordt apart aangebracht. Dit duurt meestal 20 tot 60 seconden.</Text>
          </View>
        )}
      </View>

      {state.kind === "done" && (
        <View style={styles.toggle}>
          <ChipRow>
            <Chip label="Na" selected={!showBefore} onPress={() => setShowBefore(false)} />
            <Chip label="Voor" selected={showBefore} onPress={() => setShowBefore(true)} />
          </ChipRow>
        </View>
      )}

      {state.kind === "done" && state.skipped > 0 && (
        <Text style={[type.small, styles.note]}>
          {state.note ?? "Niet alle stukken uit deze outfit konden virtueel gepast worden."}
        </Text>
      )}
      {state.kind === "error" && <Text style={[type.small, styles.error]}>{state.message}</Text>}

      {outfit && (
        <View style={styles.outfitRow}>
          <OutfitCollage items={items} size={56} />
          <View style={{ flex: 1 }}>
            <Text style={type.bodyMedium} numberOfLines={1}>
              {outfit.name}
            </Text>
            <Text style={type.small}>{items.length} stukken</Text>
          </View>
        </View>
      )}

      <Button
        label={state.kind === "done" ? "Opnieuw passen" : "Start passen"}
        icon="user-check"
        size="lg"
        onPress={start}
        loading={state.kind === "running"}
        style={{ marginTop: space.lg }}
      />
      <Button label="Andere pasfoto" variant="ghost" onPress={() => upload("library")} disabled={uploading || state.kind === "running"} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  noPhoto: { alignItems: "center", gap: space.md, paddingTop: space.xxl },
  icon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: colors.accentSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  center: { textAlign: "center" },
  stretch: { alignSelf: "stretch" },
  stage: {
    width: "100%",
    aspectRatio: 3 / 4,
    borderRadius: radius.card,
    overflow: "hidden",
    marginTop: space.sm,
    backgroundColor: "#EFECE7",
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(22,22,26,0.62)",
    alignItems: "center",
    justifyContent: "center",
    gap: space.md,
    padding: space.xl,
  },
  overlayTitle: { ...type.h3, color: colors.onAccent },
  overlayText: { ...type.small, color: "#E9E9EC", textAlign: "center" },
  toggle: { marginTop: space.md, alignItems: "center" },
  note: { marginTop: space.sm, textAlign: "center" },
  error: { color: colors.danger, marginTop: space.md, textAlign: "center" },
  outfitRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    marginTop: space.lg,
    padding: space.sm,
    borderRadius: radius.card,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
});
