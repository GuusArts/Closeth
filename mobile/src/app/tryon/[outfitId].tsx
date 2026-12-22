import { Image } from "expo-image";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { Button } from "@/components/Button";
import { Glass } from "@/components/Glass";
import { ItemImage } from "@/components/ItemImage";
import { OutfitCollage } from "@/components/OutfitCollage";
import { Screen } from "@/components/Screen";
import { errorMessage, replaceBodyPhoto, tryOn, type PickSource } from "@/lib/api";
import { useUserId } from "@/lib/auth";
import { useOutfit, useProfile } from "@/lib/data";
import { colors, fonts, radius, space, type } from "@/lib/theme";
import { outfitItems } from "@/lib/types";
import { Icon } from "@/components/Icon";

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
            <Icon name="tryon" size={32} color={colors.primary} />
          </View>
          <Text style={[type.display, styles.center]}>Eerst een foto van jezelf</Text>
          <Text style={[type.small, styles.center]}>
            Gebruik een foto van top tot teen, recht van voren, tegen een rustige achtergrond. Je foto blijft privé.
          </Text>
          <Button label="Maak een foto" icon="camera" size="lg" onPress={() => upload("camera")} loading={uploading} style={styles.stretch} />
          <Button label="Kies uit galerij" icon="library" variant="secondary" onPress={() => upload("library")} disabled={uploading} style={styles.stretch} />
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
        {state.kind === "done" && (
          <Glass style={styles.toggle}>
            <View style={styles.toggleRow} accessibilityRole="tablist">
              <Segment label="Voor" selected={showBefore} onPress={() => setShowBefore(true)} />
              <Segment label="Na" selected={!showBefore} onPress={() => setShowBefore(false)} />
            </View>
          </Glass>
        )}
        {state.kind === "running" && (
          <View style={styles.overlay}>
            <ActivityIndicator size="large" color={colors.onInk} />
            <Text style={styles.overlayTitle}>Outfit wordt aangepast…</Text>
            <Text style={styles.overlayText}>Elk kledingstuk wordt apart aangebracht. Dit duurt meestal 20 tot 60 seconden.</Text>
          </View>
        )}
      </View>

      {state.kind === "done" && state.skipped > 0 && (
        <Text style={[type.small, styles.note]}>
          {state.note ?? "Niet alle stukken uit deze outfit konden virtueel gepast worden."}
        </Text>
      )}
      {state.kind === "error" && <Text style={[type.small, styles.error]}>{state.message}</Text>}

      {outfit && (
        <View style={styles.outfitRow}>
          <OutfitCollage items={items} size={56} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={type.h2} numberOfLines={1}>
              {outfit.name}
            </Text>
            <Text style={type.small}>{items.length} stukken</Text>
          </View>
        </View>
      )}

      <Button
        label={state.kind === "done" ? "Opnieuw passen" : "Start passen"}
        icon="tryon"
        size="lg"
        onPress={start}
        loading={state.kind === "running"}
        style={{ marginTop: space.lg }}
      />
      <Button label="Andere pasfoto" variant="ghost" onPress={() => upload("library")} disabled={uploading || state.kind === "running"} />
    </Screen>
  );
}

function Segment({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.segment, selected && styles.segmentOn]}
    >
      <Text style={[styles.segmentText, selected && { color: colors.onInk }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  noPhoto: { alignItems: "center", gap: space.md, paddingTop: space.xxl },
  icon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  center: { textAlign: "center" },
  stretch: { alignSelf: "stretch" },
  stage: {
    width: "100%",
    aspectRatio: 3 / 4,
    borderRadius: radius.hero,
    overflow: "hidden",
    marginTop: space.sm,
    backgroundColor: colors.surfaceAlt,
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.overlay,
    alignItems: "center",
    justifyContent: "center",
    gap: space.md,
    padding: space.xl,
  },
  overlayTitle: { ...type.h2, color: colors.onInk },
  overlayText: { ...type.small, color: "#E8E4DE", textAlign: "center" },
  toggle: { position: "absolute", top: space.md, left: space.md, padding: 4 },
  toggleRow: { flexDirection: "row", gap: 2 },
  segment: { height: 34, paddingHorizontal: space.lg, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  segmentOn: { backgroundColor: colors.primary },
  segmentText: { fontFamily: fonts.bodySemi, fontSize: 13, color: colors.ink },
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
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
});
