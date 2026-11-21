import { Feather } from "@expo/vector-icons";
import { router } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { Button } from "@/components/Button";
import { EmptyState } from "@/components/EmptyState";
import { ItemImage } from "@/components/ItemImage";
import { Screen } from "@/components/Screen";
import { ScreenHeader } from "@/components/ScreenHeader";
import { useTabBarSpace } from "@/lib/layout";
import { SectionHeader } from "@/components/SectionHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { errorMessage, replaceBodyPhoto, type PickSource } from "@/lib/api";
import { useUserId } from "@/lib/auth";
import { useProfile, useTryOns } from "@/lib/data";
import { colors, PAGE, radius, space, type } from "@/lib/theme";

const TIPS: { icon: "maximize" | "square" | "sun"; text: string }[] = [
  { icon: "maximize", text: "Van top tot teen in beeld, recht van voren" },
  { icon: "square", text: "Rustige, effen achtergrond" },
  { icon: "sun", text: "Goed licht, strakke kleding of ondergoed werkt het best" },
];

export default function TryOnTab() {
  const userId = useUserId();
  const { data: profile, reload } = useProfile();
  const { data: results } = useTryOns();
  const [uploading, setUploading] = useState(false);
  const { width } = useWindowDimensions();
  const tile = (width - PAGE * 2 - space.md * 2) / 3;
  const tabSpace = useTabBarSpace();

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

  return (
    <Screen bottomSpace={tabSpace}>
      <ScreenHeader eyebrow="Virtueel passen" title="Passen" />
      <Text style={[type.small, { marginTop: space.sm }]}>Kies een outfit en zie hoe het jou staat.</Text>

      <View style={styles.photoCard}>
        <ItemImage path={profile?.default_photo_path} bucket="photos" style={styles.photo} accessibilityLabel="Je pasfoto" />
        <View style={{ flex: 1, gap: space.sm }}>
          <Text style={type.label}>Je pasfoto</Text>
          <Text style={type.small}>
            {profile?.default_photo_path ? "Deze foto gebruiken we voor virtueel passen." : "Nog geen foto. Voeg er een toe om te kunnen passen."}
          </Text>
          <Button
            label={profile?.default_photo_path ? "Vervang foto" : "Foto maken"}
            icon="camera"
            variant={profile?.default_photo_path ? "secondary" : "primary"}
            onPress={() => upload("camera")}
            loading={uploading}
          />
          <Button label="Uit galerij" variant="ghost" onPress={() => upload("library")} disabled={uploading} />
        </View>
      </View>

      <View style={styles.tips}>
        {TIPS.map((t) => (
          <View key={t.text} style={styles.tip}>
            <Feather name={t.icon} size={15} color={colors.gold} />
            <Text style={[type.small, { flex: 1, color: colors.ink }]}>{t.text}</Text>
          </View>
        ))}
      </View>

      <Button label="Kies een outfit om te passen" icon="layers" size="lg" onPress={() => router.push("/(tabs)/outfits")} style={{ marginTop: space.xxl }} />

      <SectionHeader title="Eerder gepast" />
      {results.length === 0 ? (
        <EmptyState icon="user-check" title="Nog niets gepast" text="Je resultaten verschijnen hier." />
      ) : (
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
  photoCard: {
    flexDirection: "row",
    gap: space.lg,
    marginTop: space.xl,
    padding: space.md,
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  photo: { width: 120, height: 160, borderRadius: radius.sm },
  tips: {
    gap: space.md,
    marginTop: space.lg,
    padding: space.lg,
    borderRadius: radius.card,
    backgroundColor: colors.surfaceAlt,
  },
  tip: { flexDirection: "row", alignItems: "center", gap: space.md },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space.md },
  badge: { position: "absolute", top: 8, left: 8 },
});
