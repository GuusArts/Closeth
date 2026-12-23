import { Image } from "expo-image";
import { router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, { FadeIn, FadeInDown, ZoomIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "@/components/Button";
import { Hanger } from "@/components/Hanger";
import { Icon, type IconName } from "@/components/Icon";
import { JobTile } from "@/components/JobTile";
import { PieceCamera } from "@/components/PieceCamera";
import { errorMessage, MAX_PHOTOS, pickImages } from "@/lib/api";
import { useUserId } from "@/lib/auth";
import { clearDone, hangPhotos, useIntake } from "@/lib/intake";
import { colors, PAGE, space, type } from "@/lib/theme";

/** Zoveel kies je er in een keer uit je galerij. */
const AT_A_TIME = 20;

/** Ophangen: maak foto's achter elkaar door, kies er een stapel, of haal iets uit een winkel. De rest gaat vanzelf. */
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
      ? "Wat hang je op?"
      : busy > 0
        ? "Closeth knipt en strijkt"
        : jobs.some((j) => j.state === "failed")
          ? "Bijna alles hangt"
          : "Alles hangt";
  return (
    <View style={styles.plum}>
      <StatusBar style="light" />
      <View style={[styles.head, { paddingTop: insets.top + space.md }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Sluiten" onPress={() => router.back()} style={styles.close}>
          <Icon name="close" size={22} color={colors.ink} weight="regular" />
        </Pressable>
        {jobs.length > 0 && !picked && <Text style={[type.eyebrow, styles.soft, { flex: 1 }]}>{busy > 0 ? "je kunt gewoon verder, dit gaat vanzelf" : "tik op een stuk om het te bekijken"}</Text>}
      </View>

      {picked ? (
        <View style={styles.fan}>
          {picked.slice(0, 5).map((uri, i, all) => (
            <Animated.View
              key={uri + i}
              entering={ZoomIn.delay(i * 60).springify().damping(12)}
              style={[styles.card, { transform: [{ translateX: (i - (all.length - 1) / 2) * 44 }, { rotate: `${(i - (all.length - 1) / 2) * 7}deg` }] }]}
            >
              <Image source={{ uri }} style={styles.print} contentFit="cover" />
            </Animated.View>
          ))}
        </View>
      ) : jobs.length > 0 ? (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.grid} showsVerticalScrollIndicator={false}>
          {jobs.map((job) => (
            <JobTile key={job.id} job={job} width={cell} dark />
          ))}
        </ScrollView>
      ) : (
        <Animated.View entering={FadeIn.duration(300)} style={styles.bare}>
          <Hanger width={250} />
        </Animated.View>
      )}

      <View style={[styles.foot, { paddingBottom: insets.bottom + space.xl }]}>
        <Text style={[jobs.length && !picked ? type.display : type.title, { color: colors.onInk }]} accessibilityRole="header">
          {title}
        </Text>
        {picked ? (
          <Animated.View entering={FadeInDown.duration(220)} style={{ gap: space.md }}>
            <Button label={`${picked.length} losse stukken`} icon="stack" variant="secondary" onPress={() => hang(picked.map((uri) => [uri]))} />
            {picked.length <= MAX_PHOTOS && <Choice icon="reanalyse" label={`1 stuk, ${picked.length} keer op de foto`} onPress={() => hang([picked])} />}
            <Pressable accessibilityRole="button" onPress={() => setPicked(null)} style={styles.plain}>
              <Text style={[type.h3, styles.link]}>Toch niet</Text>
            </Pressable>
          </Animated.View>
        ) : (
          <>
            {jobs.length === 0 && <Text style={[type.body, styles.soft]}>Leg het plat neer en klik door: elke foto is een nieuw stuk. Uitknippen, strijken en herkennen gaat vanzelf.</Text>}
            <Button label={jobs.length ? "Nog meer fotograferen" : "Camera"} icon="camera" variant="secondary" onPress={() => setCamera(true)} />
            <View style={styles.row}>
              <Choice icon="library" label="Galerij" onPress={library} />
              <Choice icon="shop" label="Uit een winkel" onPress={() => router.dismissTo("/(tabs)/shop")} />
            </View>
          </>
        )}
      </View>
    </View>
  );
}

function Choice({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.choice, pressed && { transform: [{ scale: 0.97 }] }]}>
      <Icon name={icon} size={20} color={colors.onInk} weight="regular" />
      <Text style={[type.h3, { color: colors.onInk }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  plum: { flex: 1, backgroundColor: colors.smart },
  head: { flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: PAGE, paddingBottom: space.md },
  close: { width: 48, height: 48, borderRadius: 14, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center" },
  soft: { color: colors.smartSoft },
  bare: { flex: 1, alignItems: "center", justifyContent: "center" },
  fan: { flex: 1, alignItems: "center", justifyContent: "center" },
  card: { position: "absolute" },
  print: { width: 170, height: 220, borderRadius: 6, borderWidth: 6, borderColor: colors.bg },
  grid: { flexDirection: "row", flexWrap: "wrap", columnGap: space.lg, rowGap: space.md, paddingHorizontal: PAGE, paddingTop: space.md, paddingBottom: space.xl },
  foot: { paddingHorizontal: PAGE, paddingTop: space.lg, gap: space.md },
  row: { flexDirection: "row", gap: space.md },
  choice: { flexGrow: 1, minHeight: 54, paddingHorizontal: space.md, flexDirection: "row", gap: space.sm, alignItems: "center", justifyContent: "center", borderRadius: 16, borderWidth: 2, borderStyle: "dashed", borderColor: colors.pink },
  plain: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  link: { color: colors.onInk, textDecorationLine: "underline" },
});
