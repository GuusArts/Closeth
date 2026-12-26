import { router } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { Button } from "@/components/Button";
import { ItemImage } from "@/components/ItemImage";
import { Screen } from "@/components/Screen";
import { SectionHeader } from "@/components/SectionHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { Alert } from "@/lib/alert";
import { errorMessage, replaceBodyPhoto, type PickSource } from "@/lib/api";
import { useUserId } from "@/lib/auth";
import { useProfile, useTryOns } from "@/lib/data";
import { colors, PAGE, radius, space, type } from "@/lib/theme";
import { Icon } from "@/components/Icon";

export default function TryOnTab() {
  const userId = useUserId();
  const { data: profile, loading, reload } = useProfile();
  const { data: results } = useTryOns();
  const [uploading, setUploading] = useState(false);
  const { width } = useWindowDimensions();
  const photo = profile?.default_photo_path;
  const tile = (width - PAGE * 2 - space.md * 2) / 3;

  async function upload(source: PickSource) {
    setUploading(true);
    try {
      await replaceBodyPhoto(userId, source);
      await reload();
    } catch (err) {
      Alert.alert("Foto uploaden", errorMessage(err));
    } finally {
      setUploading(false);
    }
  }

  function ask() {
    Alert.alert("Andere foto", "Van top tot teen, recht van voren en met goed licht.", [
      { text: "Camera", onPress: () => upload("camera") },
      { text: "Galerij", onPress: () => upload("library") },
      { text: "Annuleren", style: "cancel" },
    ]);
  }

  return (
    <Screen edges={["bottom"]}>
      {photo ? (
        <>
          <ItemImage path={photo} bucket="photos" style={styles.photo} accessibilityLabel="Je pasfoto" />
          <Button label="Kies een outfit om te passen" onPress={() => router.dismissTo("/(tabs)/outfits")} />
          <Button label="Andere foto" variant="ghost" onPress={ask} loading={uploading} />
        </>
      ) : loading ? (
        <ActivityIndicator color={colors.ink} style={{ marginTop: 80 }} />
      ) : (
        <View style={styles.begin}>
          <Icon name="tryon" size={56} color={colors.ink} weight="regular" />
          <Text style={[type.display, { textAlign: "center" }]} accessibilityRole="header">
            Zie hoe het jou staat
          </Text>
          <Text style={[type.body, { textAlign: "center", color: colors.muted }]}>Eén foto is genoeg: van top tot teen, recht van voren en met goed licht.</Text>
          <Button label="Maak een foto" icon="camera" onPress={() => upload("camera")} loading={uploading} style={{ alignSelf: "stretch" }} />
          <Pressable accessibilityRole="button" onPress={() => upload("library")} disabled={uploading} hitSlop={12} style={({ pressed }) => pressed && { opacity: 0.5 }}>
            <Text style={type.link}>Of kies er een uit je galerij</Text>
          </Pressable>
        </View>
      )}

      {results.length > 0 && <SectionHeader title="Eerder gepast" />}
      {results.length > 0 && (
        <View style={styles.grid}>
          {results.map((r) => (
            <Pressable
              key={r.id}
              accessibilityRole="button"
              accessibilityLabel="Bekijk outfit"
              disabled={!r.outfit_id}
              onPress={() => r.outfit_id && router.push({ pathname: "/outfit/[id]", params: { id: r.outfit_id } })}
              style={{ width: tile }}
            >
              <ItemImage path={r.result_path ?? r.photo_path} bucket="photos" style={{ width: tile, height: (tile * 4) / 3, borderRadius: radius.card }} />
              {r.status !== "done" && (
                <View style={styles.badge}>
                  <StatusBadge status={r.status} onImage />
                </View>
              )}
            </Pressable>
          ))}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  photo: { width: "64%", aspectRatio: 3 / 4, alignSelf: "center", marginVertical: space.xl, borderRadius: radius.card },
  begin: { alignItems: "center", gap: space.lg, paddingTop: space.xxxl * 2, paddingHorizontal: space.md },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space.md },
  badge: { position: "absolute", top: 8, left: 8 },
});
