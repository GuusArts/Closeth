import { Image } from "expo-image";
import { router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, { FadeIn, FadeInDown, ZoomIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "@/components/Button";
import { Hanger } from "@/components/Hanger";
import { IconButton } from "@/components/IconButton";
import { JobTile } from "@/components/JobTile";
import { PieceCamera } from "@/components/PieceCamera";
import { Alert } from "@/lib/alert";
import { errorMessage, MAX_PHOTOS, pickImages } from "@/lib/api";
import { useUserId } from "@/lib/auth";
import { clearDone, hangPhotos, useIntake } from "@/lib/intake";
import { openQuick } from "@/lib/quick";
import { colors, PAGE, radius, space, type } from "@/lib/theme";

/** Zoveel kies je er in een keer uit je galerij. */
const AT_A_TIME = 20;

/** Eigen foto's: maak er een paar achter elkaar of kies er een stapel. De rest gaat vanzelf. Uit een winkel gaat het sneller en mooier (QuickAdd). */
export default function AddItem() {
  const userId = useUserId();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const jobs = useIntake();
  const [camera, setCamera] = useState(false);
  /** Net gekozen foto's waarvan nog niet duidelijk is of het een of meer stukken zijn. */
  const [picked, setPicked] = useState<string[] | null>(null);

  // Wat klaar is, hoeft er de volgende keer niet meer te staan.
  useEffect(() => clearDone, []);

  async function library() {
    setCamera(false);
    try {
      const uris = await pickImages("library", AT_A_TIME);
      if (uris.length === 1) hangPhotos(userId, [uris]);
      else if (uris.length) setPicked(uris);
    } catch (err) {
      Alert.alert("Foto kiezen", errorMessage(err));
    }
  }
  function hang(pieces: string[][]) {
    setPicked(null);
    hangPhotos(userId, pieces);
  }

  if (camera) return <PieceCamera userId={userId} onClose={() => setCamera(false)} onLibrary={library} />;

  const busy = jobs.filter((j) => j.state === "busy" || j.state === "waiting").length;
  const cell = (width - PAGE * 2 - space.lg * 2) / 3;
  const title = picked
    ? `${picked.length} foto's`
    : jobs.length === 0
      ? "Je eigen foto's"
      : busy > 0
        ? "Closeth knipt en strijkt"
        : jobs.some((j) => j.state === "failed")
          ? "Bijna alles hangt"
          : "Alles hangt";
  return (
    <View style={styles.root}>
      <StatusBar style="dark" />
      <View style={[styles.head, { paddingTop: insets.top + space.md }]}>
        <IconButton icon="close" accessibilityLabel="Sluiten" onPress={() => router.back()} />
        {jobs.length > 0 && !picked && <Text style={[type.small, { flex: 1 }]}>{busy > 0 ? "Je kunt gewoon verder, dit gaat vanzelf" : "Tik op een stuk om het te bekijken"}</Text>}
      </View>

      {picked ? (
        <View style={styles.fan}>
          {picked.slice(0, 5).map((uri, i, all) => (
            <Animated.View
              key={uri + i}
              entering={ZoomIn.delay(i * 60).springify().damping(12).stiffness(170).mass(1)}
              style={[styles.card, { transform: [{ translateX: (i - (all.length - 1) / 2) * 44 }, { rotate: `${(i - (all.length - 1) / 2) * 7}deg` }] }]}
            >
              <Image source={{ uri }} style={styles.print} contentFit="cover" />
            </Animated.View>
          ))}
        </View>
      ) : jobs.length > 0 ? (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.grid} showsVerticalScrollIndicator={false}>
          {jobs.map((job) => (
            <JobTile key={job.id} job={job} width={cell} />
          ))}
        </ScrollView>
      ) : (
        <Animated.View entering={FadeIn.duration(300)} style={styles.bare}>
          <Hanger width={210} />
        </Animated.View>
      )}

      <View style={[styles.foot, { paddingBottom: insets.bottom + space.xl }]}>
        <Text style={jobs.length && !picked ? type.display : type.title} accessibilityRole="header">
          {title}
        </Text>
        {picked ? (
          <Animated.View entering={FadeInDown.duration(220)} style={{ gap: space.md }}>
            <Button label={`${picked.length} losse stukken`} icon="stack" onPress={() => hang(picked.map((uri) => [uri]))} />
            {picked.length <= MAX_PHOTOS && <Button variant="secondary" icon="reanalyse" label={`1 stuk, ${picked.length} keer op de foto`} onPress={() => hang([picked])} />}
            <Pressable accessibilityRole="button" onPress={() => setPicked(null)} style={styles.plain}>
              <Text style={type.link}>Toch niet</Text>
            </Pressable>
          </Animated.View>
        ) : (
          <>
            {jobs.length === 0 && <Text style={[type.body, { color: colors.muted }]}>Handig voor iets dat geen winkel meer heeft. Leg het plat neer en klik door: elke foto is een nieuw stuk.</Text>}
            <Button label={jobs.length ? "Nog meer fotograferen" : "Camera"} icon="camera" onPress={() => setCamera(true)} />
            <View style={styles.row}>
              <Button variant="secondary" icon="library" label="Galerij" onPress={library} style={styles.choice} />
              <Button variant="secondary" icon="search" label="Zoek liever" onPress={() => openQuick()} style={styles.choice} />
            </View>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  head: { flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: PAGE, paddingBottom: space.md },
  bare: { flex: 1, alignItems: "center", justifyContent: "center" },
  fan: { flex: 1, alignItems: "center", justifyContent: "center" },
  card: { position: "absolute" },
  print: { width: 170, height: 220, borderRadius: radius.card, borderWidth: 3, borderColor: colors.bg },
  grid: { flexDirection: "row", flexWrap: "wrap", columnGap: space.lg, rowGap: space.md, paddingHorizontal: PAGE, paddingTop: space.md, paddingBottom: space.xl },
  foot: { paddingHorizontal: PAGE, paddingTop: space.lg, gap: space.md },
  row: { flexDirection: "row", gap: space.md },
  choice: { flex: 1, paddingHorizontal: space.sm },
  plain: { minHeight: 44, alignItems: "center", justifyContent: "center" },
});
