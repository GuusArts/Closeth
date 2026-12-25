import { CameraView, useCameraPermissions } from "expo-camera";
import { Image } from "expo-image";
import * as Linking from "expo-linking";
import { StatusBar } from "expo-status-bar";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, { LinearTransition, useAnimatedStyle, useSharedValue, withSequence, withTiming, ZoomIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MAX_PHOTOS } from "@/lib/api";
import { sharpCamera } from "@/lib/camera";
import { click } from "@/lib/feel";
import { addToJob, hangPhotos, useIntake } from "@/lib/intake";
import { colors, fonts, PAGE, radius, space, type } from "@/lib/theme";
import { Button } from "./Button";
import { Icon } from "./Icon";

sharpCamera();

/** De camera die open blijft: elke klik is een nieuw stuk, en het uitknippen loopt ondertussen door. */
export function PieceCamera({ userId, onClose, onLibrary }: { userId: string; onClose: () => void; onLibrary: () => void }) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [permission, ask] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const [live, setLive] = useState(false);
  const [broken, setBroken] = useState(false);
  const [shooting, setShooting] = useState(false);
  /** Wat je nu gefotografeerd hebt, nieuwste eerst. */
  const [shot, setShot] = useState<string[]>([]);
  const jobs = useIntake();
  const mine = shot.flatMap((id) => jobs.find((j) => j.id === id) ?? []);
  const last = mine[0];
  const flash = useSharedValue(0);
  const flashStyle = useAnimatedStyle(() => ({ opacity: flash.value }));

  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain) ask();
  }, [permission, ask]);

  async function shoot(same: boolean) {
    if (!live || shooting) return;
    setShooting(true);
    click();
    flash.set(withSequence(withTiming(0.85, { duration: 40 }), withTiming(0, { duration: 260 })));
    try {
      const photo = await camera.current?.takePictureAsync({ quality: 0.9, imageType: "jpg", shutterSound: false });
      if (!photo) return;
      if (same && last) addToJob(last.id, photo.uri);
      else {
        const [id] = hangPhotos(userId, [[photo.uri]]);
        setShot((v) => [id, ...v]);
      }
    } catch {
      setBroken(true);
    } finally {
      setShooting(false);
    }
  }

  const refused = permission && !permission.granted && !permission.canAskAgain;
  if (broken || refused) {
    return (
      <View style={[styles.root, styles.message, { paddingTop: insets.top, paddingBottom: insets.bottom + space.xl }]}>
        <StatusBar style="light" />
        <Text style={[type.display, { color: colors.onInk }]}>{refused ? "Closeth mag de camera nog niet gebruiken" : "De camera doet het even niet"}</Text>
        {refused && Platform.OS === "web" && <Text style={[type.body, { color: colors.onInk }]}>Zet de camera aan bij Instellingen, Apps, Safari, Camera. Een foto kiezen kan ook altijd.</Text>}
        {refused && Platform.OS !== "web" && <Button label="Naar de instellingen" variant="secondary" onPress={() => Linking.openSettings()} />}
        <Button label="Kies uit galerij" icon="library" variant="secondary" onPress={onLibrary} />
        <Pressable accessibilityRole="button" onPress={onClose} style={styles.plain}>
          <Text style={[type.h3, { color: colors.onInk, textDecorationLine: "underline" }]}>Terug</Text>
        </Pressable>
      </View>
    );
  }

  const more = last && last.photos.length < MAX_PHOTOS;
  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      {permission?.granted ? (
        <CameraView ref={camera} style={StyleSheet.absoluteFill} facing="back" onCameraReady={() => setLive(true)} onMountError={() => setBroken(true)} />
      ) : (
        <ActivityIndicator style={StyleSheet.absoluteFill} color={colors.onInk} />
      )}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.onInk }, flashStyle]} />

      <View pointerEvents="none" style={[styles.frame, { top: insets.top + 84, height: height - insets.top - insets.bottom - 84 - 268 }]}>
        <Corner style={{ left: 0, top: 0, borderLeftWidth: 3, borderTopWidth: 3 }} />
        <Corner style={{ right: 0, top: 0, borderRightWidth: 3, borderTopWidth: 3 }} />
        <Corner style={{ left: 0, bottom: 0, borderLeftWidth: 3, borderBottomWidth: 3 }} />
        <Corner style={{ right: 0, bottom: 0, borderRightWidth: 3, borderBottomWidth: 3 }} />
      </View>

      <View style={[styles.top, { top: insets.top + space.md }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Camera sluiten" onPress={onClose} style={styles.close}>
          <Icon name="close" size={22} color={colors.ink} weight="regular" />
        </Pressable>
        <Text style={styles.tip}>{mine.length === 0 ? "Leg het plat en vrij in beeld" : mine.length === 1 ? "Hangt. Pak het volgende stuk" : `${mine.length} stukken opgehangen`}</Text>
      </View>

      <View style={[styles.bottom, { paddingBottom: insets.bottom + space.lg }]}>
        <View style={styles.rail}>
          <View style={styles.rod} />
          {mine.slice(0, 7).map((job) => (
            <Animated.View key={job.id} entering={ZoomIn.springify().damping(11).stiffness(170).mass(1)} layout={LinearTransition.springify().damping(16).stiffness(170).mass(1)}>
              <View style={styles.hook} />
              <Image source={{ uri: job.photos[job.photos.length - 1] }} style={styles.thumb} contentFit="cover" />
              {job.state === "done" && (
                <Animated.View entering={ZoomIn.springify().damping(9).stiffness(170).mass(1)} style={styles.done}>
                  <Icon name="check" size={12} color={colors.onInk} weight="bold" />
                </Animated.View>
              )}
            </Animated.View>
          ))}
        </View>
        <View style={styles.controls}>
          <Side>
            {more && (
              <Pressable accessibilityRole="button" accessibilityLabel="Nog een foto van hetzelfde stuk" onPress={() => shoot(true)} style={({ pressed }) => [styles.same, pressed && { transform: [{ scale: 0.92 }] }]}>
                <Image source={{ uri: last.photos[0] }} style={styles.sameImage} contentFit="cover" />
                <View style={styles.plus}>
                  <Icon name="add" size={13} color={colors.onInk} weight="bold" />
                </View>
              </Pressable>
            )}
            {more && <Text style={styles.sideText}>zelfde stuk</Text>}
          </Side>
          <Pressable accessibilityRole="button" accessibilityLabel="Foto maken" accessibilityState={{ disabled: !live || shooting }} disabled={!live || shooting} onPress={() => shoot(false)} style={({ pressed }) => [styles.shutter, (pressed || shooting) && { transform: [{ scale: 0.9 }] }, !live && { opacity: 0.5 }]}>
            <View style={styles.shutterDot} />
          </Pressable>
          <Side>
            {mine.length > 0 && (
              <Pressable accessibilityRole="button" onPress={onClose} style={({ pressed }) => [styles.finish, pressed && { transform: [{ scale: 0.94 }] }]}>
                <Text style={[type.h3, { color: colors.ink }]}>Klaar</Text>
              </Pressable>
            )}
          </Side>
        </View>
      </View>
    </View>
  );
}

const Side = ({ children }: { children: ReactNode }) => <View style={styles.side}>{children}</View>;
const Corner = ({ style }: { style: object }) => <View style={[styles.corner, style]} />;

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFill, backgroundColor: colors.ink },
  message: { justifyContent: "flex-end", paddingHorizontal: PAGE, gap: space.lg },
  plain: { minHeight: 48, alignItems: "center", justifyContent: "center" },
  frame: { position: "absolute", left: 30, right: 30 },
  corner: { position: "absolute", width: 34, height: 34, borderColor: "rgba(255,255,255,0.85)" },
  top: { position: "absolute", left: PAGE, right: PAGE, flexDirection: "row", alignItems: "center", gap: space.md },
  close: { width: 48, height: 48, borderRadius: radius.card, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center" },
  tip: { flex: 1, fontFamily: fonts.bodySemi, fontSize: 16, lineHeight: 21, color: colors.onInk, textShadowColor: "rgba(0,0,0,0.6)", textShadowRadius: 6 },
  bottom: { position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: colors.ink, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingTop: space.xl },
  rail: { height: 92, flexDirection: "row", gap: space.md, paddingHorizontal: PAGE, overflow: "hidden" },
  rod: { position: "absolute", left: 0, right: 0, top: 6, height: 1, backgroundColor: colors.onInkMuted },
  hook: { alignSelf: "center", width: 1, height: 16, marginTop: 6, backgroundColor: colors.onInkMuted },
  thumb: { width: 46, height: 58, borderRadius: 6 },
  done: { position: "absolute", right: -6, bottom: 4, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.thread, alignItems: "center", justifyContent: "center" },
  controls: { flexDirection: "row", alignItems: "center", paddingHorizontal: PAGE, paddingTop: space.md },
  side: { flex: 1, minHeight: 84, alignItems: "center", justifyContent: "center", gap: 5 },
  sideText: { ...type.small, color: colors.onInkMuted },
  same: { width: 56, height: 56 },
  sameImage: { width: 56, height: 56, borderRadius: radius.card },
  plus: { position: "absolute", right: -7, top: -7, width: 24, height: 24, borderRadius: 12, backgroundColor: colors.thread, alignItems: "center", justifyContent: "center" },
  shutter: { width: 84, height: 84, borderRadius: 42, borderWidth: 4, borderColor: colors.onInk, alignItems: "center", justifyContent: "center" },
  shutterDot: { width: 66, height: 66, borderRadius: 33, backgroundColor: colors.onInk },
  finish: { minHeight: 52, minWidth: 84, paddingHorizontal: space.lg, borderRadius: radius.card, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center" },
});
