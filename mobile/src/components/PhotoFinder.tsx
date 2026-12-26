import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import Animated, { FadeIn, FadeInDown } from "react-native-reanimated";
import { errorMessage, pickImages } from "@/lib/api";
import { useUserId } from "@/lib/auth";
import { click, done } from "@/lib/feel";
import { openOutside } from "@/lib/outside";
import { readPasted } from "@/lib/pasted";
import { type Found, lensUrl, type Match, photosBehind, searchByPhoto, takePhoto } from "@/lib/photo-search";
import { colors, PAGE, radius, space, type } from "@/lib/theme";
import type { ClothingItem } from "@/lib/types";
import { Button } from "./Button";
import { Cutout } from "./Cutout";
import { IconButton } from "./IconButton";
import { Sheet } from "./Sheet";

type Step = { at: "start" } | { at: "paste" } | { at: "busy"; text: string } | { at: "matches"; matches: Match[] } | ({ at: "choose" } & Found);

interface Props {
  item: ClothingItem;
  open: boolean;
  onClose: () => void;
  /** De nieuwe foto hangt. */
  onTaken: () => void;
}

/** Zoekt met je eigen foto naar een nette productfoto van hetzelfde stuk, en hangt die op. */
export function PhotoFinder(props: Props) {
  return (
    <Sheet open={props.open} onClose={props.onClose}>
      {props.open && <Finder {...props} />}
    </Sheet>
  );
}

function Finder({ item, onClose, onTaken }: Props) {
  const userId = useUserId();
  const { width } = useWindowDimensions();
  const [step, setStep] = useState<Step>({ at: "start" });
  const [note, setNote] = useState("");
  const [typed, setTyped] = useState("");
  const [picked, setPicked] = useState(0);
  // Een browser opent alleen direct na een tik een venster, dus het adres ligt al klaar. Na tien minuten verloopt het.
  const [lens, setLens] = useState<string>();
  const path = item.image_path;
  useEffect(() => {
    if (!path) return;
    let gone = false;
    const renew = () => lensUrl(path).then((url) => !gone && setLens(url), (err) => !gone && setNote(errorMessage(err)));
    renew();
    const timer = setInterval(renew, 8 * 60 * 1000);
    return () => {
      gone = true;
      clearInterval(timer);
    };
  }, [path]);

  const show = (found: Found) => {
    setPicked(0);
    setStep({ at: "choose", ...found });
  };
  /** Doet iets dat even duurt; bij pech terug naar plakken, met de reden erbij. */
  async function during(text: string, back: Step, work: () => Promise<void>) {
    setNote("");
    setStep({ at: "busy", text });
    try {
      await work();
    } catch (err) {
      setNote(errorMessage(err));
      setStep(back);
    }
  }

  function search() {
    if (!path) return;
    click();
    during("Zoeken bij alle winkels…", { at: "start" }, async () => {
      const matches = await searchByPhoto(item.photos?.find((p) => p.path === path) ?? { path });
      if (matches.length) setStep({ at: "matches", matches });
      else {
        setNote("Niets gevonden dat hierop lijkt. Google kijkt bij nog meer winkels.");
        setStep({ at: "start" });
      }
    });
  }
  function google() {
    click();
    if (!lens) return;
    setNote(openOutside(lens) ? "" : "Je browser hield het venster tegen. Tik op Google openen.");
    setStep({ at: "paste" });
  }
  async function paste() {
    click();
    let copied;
    try {
      copied = await readPasted();
    } catch {
      return setNote("Plakken mag niet van je browser. Plak de link in het veld.");
    }
    if (copied.image) return show({ images: [copied.image] });
    if (!copied.text?.trim()) return setNote("Er is nog niets gekopieerd.");
    follow(copied.text);
  }
  const follow = (text: string) => during("Foto ophalen…", { at: "paste" }, async () => show(await photosBehind(text)));
  async function library() {
    try {
      const uris = await pickImages("library", 1);
      if (uris.length) show({ images: uris });
    } catch (err) {
      setNote(errorMessage(err));
    }
  }
  const take = (found: Found) =>
    during("Uitknippen en strijken…", { at: "choose", ...found }, async () => {
      await takePhoto(userId, item, found.images[picked], found.product);
      done();
      onTaken();
    });

  const third = (width - PAGE * 2 - space.sm * 2) / 3, half = (width - PAGE * 2 - space.md) / 2;
  const title = step.at === "choose" ? "Deze ophangen?" : step.at === "matches" ? "Welke is het?" : "Betere foto zoeken";
  return (
    <>
      <View style={styles.head}>
        <Text style={[type.display, { flex: 1 }]} accessibilityRole="header">
          {title}
        </Text>
        <IconButton icon="close" accessibilityLabel="Sluiten" onPress={onClose} />
      </View>

      {step.at === "start" && (
        <>
          <Text style={type.body}>Closeth zoekt met jouw foto hetzelfde stuk bij winkels. Een productfoto knipt bijna altijd mooier uit, en staat ook in 3D beter.</Text>
          <Button label="Zoek bij winkels" icon="search" onPress={search} disabled={!path} />
          <Button label="Zoek met Google" icon="external" variant="secondary" onPress={google} disabled={!lens} />
          <Button label="Ik heb al een foto of link" variant="secondary" onPress={() => setStep({ at: "paste" })} />
          <Text style={styles.fine}>Alleen deze foto gaat naar de productzoeker van Shopify of naar Google, en pas na je tik.</Text>
        </>
      )}

      {step.at === "paste" && (
        <Animated.View entering={FadeIn.duration(180)} style={{ gap: space.lg }}>
          <View style={{ gap: space.sm }}>
            {["Tik in Google op hetzelfde stuk", "Houd de foto ingedrukt en kies Kopieer", "Kom terug en tik hier op Plak"].map((line, i) => (
              <View key={line} style={styles.line}>
                <Text style={styles.number}>{i + 1}</Text>
                <Text style={[type.body, { flex: 1 }]}>{line}</Text>
              </View>
            ))}
          </View>
          <Button label="Plak foto of link" icon="paste" onPress={paste} />
          <View style={{ flexDirection: "row", gap: space.md }}>
            <Button label="Galerij" icon="library" variant="secondary" onPress={library} style={styles.choice} />
            <Button label="Google" icon="external" variant="secondary" disabled={!lens} onPress={() => lens && openOutside(lens)} style={styles.choice} />
          </View>
          <TextInput
            style={styles.input}
            value={typed}
            onChangeText={setTyped}
            onSubmitEditing={() => typed.trim() && follow(typed)}
            placeholder="Of plak hier een link"
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="go"
            accessibilityLabel="Link naar een foto of winkelpagina"
          />
        </Animated.View>
      )}

      {step.at === "busy" && (
        <View style={styles.busy}>
          <ActivityIndicator color={colors.ink} />
          <Text style={type.body}>{step.text}</Text>
        </View>
      )}

      {step.at === "matches" && (
        <>
        <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={styles.grid} showsVerticalScrollIndicator={false}>
          {step.matches.map((m) => (
            <Pressable key={m.imageUrl} accessibilityRole="button" accessibilityLabel={`${m.title}, ${m.source ?? "winkel"}`} onPress={() => show({ images: [m.imageUrl] })} style={{ width: third, gap: 4 }}>
              <Image source={{ uri: m.thumbUrl }} style={[styles.image, { width: third, height: third * 1.2 }]} contentFit="cover" transition={120} />
              <Text style={[type.tag, { textAlign: "center" }]} numberOfLines={1}>
                {m.source ?? m.title}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
        <Button label="Staat hij er niet bij? Zoek met Google" icon="external" variant="secondary" onPress={google} disabled={!lens} />
        </>
      )}

      {step.at === "choose" && (
        <Animated.View entering={FadeInDown.duration(220)} style={{ gap: space.lg }}>
          <View style={{ flexDirection: "row", gap: space.md }}>
            <View style={{ width: half, gap: space.sm }}>
              <View style={[styles.image, styles.now, { width: half, height: half * 1.2 }]}>
                <Cutout item={item} width={half * 0.86} height={half * 1.06} />
              </View>
              <Text style={styles.under}>Nu</Text>
            </View>
            <View style={{ width: half, gap: space.sm }}>
              <Image source={{ uri: step.images[picked] }} style={[styles.image, styles.fresh, { width: half, height: half * 1.2 }]} contentFit="contain" transition={120} accessibilityLabel="Nieuwe foto" />
              <Text style={styles.under}>Nieuw</Text>
            </View>
          </View>
          {step.images.length > 1 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.options}>
              {step.images.map((uri, i) => (
                <Pressable key={uri} accessibilityRole="radio" accessibilityState={{ checked: i === picked }} accessibilityLabel={`Foto ${i + 1}`} onPress={() => setPicked(i)} style={[styles.option, i === picked && { borderColor: colors.ink }]}>
                  <Image source={{ uri }} style={{ width: "100%", height: "100%" }} contentFit="cover" />
                </Pressable>
              ))}
            </ScrollView>
          )}
          <Button label="Gebruik deze foto" icon="check" onPress={() => take({ images: step.images, product: step.product })} />
          <Button label="Andere foto" variant="ghost" onPress={() => setStep({ at: "paste" })} />
        </Animated.View>
      )}

      {note ? <Text style={[type.small, { color: colors.threadText, textAlign: "center" }]}>{note}</Text> : null}
    </>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: space.md },
  fine: { ...type.small, textAlign: "center" },
  line: { flexDirection: "row", alignItems: "center", gap: space.md },
  number: { ...type.h3, width: 28, height: 28, lineHeight: 28, borderRadius: 14, overflow: "hidden", backgroundColor: colors.surface, textAlign: "center" },
  choice: { flex: 1, paddingHorizontal: space.sm },
  // 16 px of groter: anders zoomt een iPhone in zodra je in het veld tikt.
  input: { height: 48, borderRadius: radius.card, backgroundColor: colors.surface, paddingHorizontal: space.lg, ...type.body, lineHeight: undefined, fontSize: 16 },
  busy: { minHeight: 160, alignItems: "center", justifyContent: "center", gap: space.md },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  image: { borderRadius: radius.card, backgroundColor: colors.surface, overflow: "hidden" },
  now: { alignItems: "center", justifyContent: "center" },
  fresh: { backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.line },
  under: { ...type.small, textAlign: "center" },
  options: { gap: space.sm, flexGrow: 1, justifyContent: "center" },
  option: { width: 56, height: 68, borderRadius: radius.sm, borderWidth: 2, borderColor: "transparent", overflow: "hidden", backgroundColor: colors.surface },
});
