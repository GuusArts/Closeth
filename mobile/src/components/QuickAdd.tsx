import AsyncStorage from "@react-native-async-storage/async-storage";
import { Image } from "expo-image";
import { router } from "expo-router";
import { Fragment, useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import Animated, { FadeIn, FadeInDown, FadeOut, useAnimatedStyle, useSharedValue, withRepeat, withTiming, ZoomIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { errorMessage, formatPrice } from "@/lib/api";
import { useUserId } from "@/lib/auth";
import { useWardrobeChanges } from "@/lib/changes";
import { click } from "@/lib/feel";
import { findProducts, type Gender, piecesOn, readLink, type Spotted, thumb } from "@/lib/find";
import { grabPasted, grabPhoto } from "@/lib/grab";
import { hangPhotos, hangProduct, type Job, retryJob, useIntake } from "@/lib/intake";
import { basics, nudge } from "@/lib/nudge";
import { openOutside } from "@/lib/outside";
import { linkIn, type Product } from "@/lib/product";
import { closeQuick, type Grabbed, type Place, useQuick } from "@/lib/quick";
import { hangOnRack } from "@/lib/rack-request";
import { supabase } from "@/lib/supabase";
import { colors, fonts, PAGE, radius, space, type } from "@/lib/theme";
import type { Part, Piece } from "@/lib/types";
import { Button } from "./Button";
import { Chip } from "./Chip";
import { ChipRow } from "./ChipRow";
import { Icon, type IconName } from "./Icon";
import { IconButton } from "./IconButton";
import { JobTile } from "./JobTile";
import { PIECE_LABELS } from "./PieceChoice";
import { Sheet } from "./Sheet";

type Found =
  | { kind: "start" }
  | { kind: "busy" }
  | { kind: "list"; products: Product[]; searchUrl: string; /** Gevonden op de code van het label. */ exact?: boolean }
  | { kind: "note"; text: string; url?: string; label?: string; exact?: boolean };

const KEY = "snel.keuze", COLS = 3;
/** Even wachten tot je klaar bent met typen. */
const PAUSE = 650;
/** Zo lang mag je het gestreken stuk zien voor het naar het rek gaat. */
const ADMIRE = 900;
const GENDERS: { key: Gender | undefined; label: string }[] = [{ key: undefined, label: "Alles" }, { key: "heren", label: "Heren" }, { key: "dames", label: "Dames" }];

/** Zit er iemand in het kledingstuk, of staat het er niet helemaal op? */
const worn = (p: Product) => p.clean !== undefined && p.clean < 0.7;

/** De lade achter de plus: zoek, plak of fotografeer iets, tik erop, en het hangt. Passen gaat meteen door naar het rek. */
export function QuickAdd() {
  const { open, query, photo, note, place, turn } = useQuick();
  const { height } = useWindowDimensions();
  return (
    <Sheet open={open} onClose={closeQuick} style={{ height: Math.round(height * 0.9), paddingBottom: 0, paddingTop: space.lg }}>
      {turn > 0 && <Quick key={turn} start={{ query, photo, note }} place={place} open={open} />}
    </Sheet>
  );
}

/** Alleen de groepen van wat je hebt, om te weten wat er mist. */
function useCloset() {
  const [items, setItems] = useState<{ category: string | null }[]>();
  const load = useCallback(() => {
    supabase
      .from("clothing_items")
      .select("category")
      .eq("owned", true)
      .then(({ data }) => data && setItems(data));
  }, []);
  useEffect(load, [load]);
  useWardrobeChanges(load);
  return items;
}

function Quick({ start, place, open }: { start: Grabbed; place: Place; open: boolean }) {
  const userId = useUserId();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const closet = useCloset();
  const jobs = useIntake();
  const [text, setText] = useState(start.query ?? "");
  const [found, setFound] = useState<Found>(start.query || start.photo ? { kind: "busy" } : start.note ? { kind: "note", text: start.note } : { kind: "start" });
  /** true: het hangt al in je kast. false: eerst passen. */
  const [choice, setChoice] = useState<boolean>();
  const [gender, setGender] = useState<Gender>();
  /** De foto waarmee je zoekt. */
  const [snap, setSnap] = useState<string>();
  /** Wat er op die foto staat, en met welk stuk je zoekt. */
  const [spotted, setSpotted] = useState<Spotted>({ pieces: [] });
  /** Wat je hier al ophing: het adres of de foto, en de plek in de ophangrij. */
  const [taken, setTaken] = useState<Record<string, string>>({});
  const [trying, setTrying] = useState<string>();
  const asked = useRef(0), typed = useRef(start.query ?? "");
  const shopping = place === "shop";
  // Zoek je iets voor een gat aan je rek, dan pas je het eerst. Met een lege kast heb je niets om bij te passen.
  const own = !shopping && (choice ?? (place === "kast" || (closet !== undefined && closet.length < 3)));
  /** Je blijft hier en tikt er zo nog een paar bij; ze hangen vast op. */
  const many = own || shopping;

  const remember = (next: { gender?: Gender }) => AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => undefined);

  async function search(ask: { query?: string; photo?: string; part?: Part; piece?: Piece; gender?: Gender }) {
    const nth = ++asked.current;
    setFound({ kind: "busy" });
    try {
      const { products, searchUrl, code } = await findProducts(ask);
      if (nth !== asked.current) return;
      if (products.length) setFound({ kind: "list", products, searchUrl, exact: code !== undefined });
      else if (code === "bar") setFound({ kind: "note", text: "Aan een streepjescode herkent een winkel je stuk hier niet. Typ de stijlcode van het label, zoals DD1391-100, of kijk bij Google.", url: searchUrl, label: "Zoek deze code bij Google", exact: true });
      else if (code) setFound({ kind: "note", text: "Deze code vind ik bij geen winkel. Google kent hem vaak wel: kopieer daar de link of de foto en plak die hier.", url: searchUrl, label: "Zoek deze code bij Google", exact: true });
      else if (ask.photo) setFound({ kind: "note", text: "Dit stuk vind ik niet bij de winkels. Je eigen foto kan ook, die knip en strijk ik voor je." });
      else setFound({ kind: "note", text: `Niets gevonden voor "${ask.query}". Probeer het met minder woorden, of met een foto.`, url: searchUrl, label: "Zoek verder bij Google" });
    } catch (err) {
      if (nth === asked.current) setFound({ kind: "note", text: errorMessage(err) });
    }
  }

  function clear() {
    asked.current++;
    typed.current = "";
    setText("");
    setSnap(undefined);
    setFound({ kind: "start" });
  }

  function onType(value: string) {
    setSnap(undefined);
    setText(value);
    if (!value.trim()) clear();
  }
  const submit = (value: string) => value.trim() && begin({ query: value.trim() });

  function hang(key: string, id: string) {
    click();
    setTaken((v) => ({ ...v, [key]: id }));
    if (!many) setTrying(id);
  }
  function take(product: Product) {
    if (many && taken[product.url]) return;
    hang(product.url, hangProduct(userId, product, own));
  }

  /** Een link is al een keuze: dat stuk gaat meteen aan de hanger. */
  async function follow(value: string) {
    const link = linkIn(value);
    if (!link) return;
    const nth = ++asked.current;
    typed.current = value.trim();
    setText(value.trim());
    setFound({ kind: "busy" });
    const product = await readLink(link);
    if (nth !== asked.current) return;
    if (product) {
      setFound({ kind: "list", products: [product], searchUrl: link });
      take(product);
      if (shopping) closeQuick();
      return;
    }
    if (Platform.OS !== "web") {
      // Deze winkel wil een echte browser: dan bladeren we er gewoon heen, met de ophangknop eronder.
      closeQuick();
      return router.push({ pathname: "/shop/browse", params: { url: link } });
    }
    setFound({ kind: "note", text: "Deze winkel laat zich niet uitlezen. Maak een schermafdruk van de productfoto en kies die hier bij Foto." });
  }

  /** Zoekt met een foto. Staat er meer op, dan alleen met het stuk waar het om gaat. */
  async function look(photo: string) {
    const nth = ++asked.current;
    typed.current = "";
    setText("");
    setSnap(photo);
    setSpotted({ pieces: [] });
    setFound({ kind: "busy" });
    const seen = await piecesOn(photo);
    if (nth !== asked.current) return;
    setSpotted(seen);
    search({ photo, part: seen.pieces.find((p) => p.piece === seen.piece)?.box, piece: seen.others ? seen.piece : undefined });
  }
  function choose({ piece, box }: Spotted["pieces"][number]) {
    if (!snap || piece === spotted.piece) return;
    click();
    setSpotted((s) => ({ ...s, piece }));
    search({ photo: snap, part: box, piece });
  }
  /** Verder met een foto, een link, een zoekwoord of een melding. */
  function begin({ photo, query, note }: Grabbed, g = gender) {
    if (photo) return look(photo);
    if (note) return setFound({ kind: "note", text: note });
    if (query && linkIn(query)) return follow(query);
    if (query) {
      typed.current = query;
      setText(query);
      setSnap(undefined);
      search({ query, gender: g });
    }
  }

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((kept) => {
        const { gender: g } = JSON.parse(kept ?? "{}") as { gender?: Gender };
        setGender(g);
        begin(start, g);
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Zoekt vanzelf zodra je even stopt met typen.
  const settle = useEffectEvent((value: string) => {
    if (value === typed.current) return;
    typed.current = value;
    if (/^https?:\/\//i.test(value)) return follow(value);
    if (value.length >= 3) search({ query: value, gender });
  });
  useEffect(() => {
    const value = text.trim(), timer = setTimeout(() => settle(value), PAUSE);
    return () => clearTimeout(timer);
  }, [text]);

  async function grab(what: () => Promise<Grabbed | undefined>) {
    click();
    const got = await what();
    if (got) begin(got);
  }
  const paste = () => grab(grabPasted), photograph = () => grab(grabPhoto);

  /** Van een foto met een hele outfit kun je elk stuk los ophangen. */
  const mine = snap && `${snap}#${spotted.piece ?? ""}`;
  function takeSnap() {
    if (!snap || !mine || taken[mine]) return;
    hang(mine, hangPhotos(userId, [[snap]], own, undefined, spotted.pieces.length > 1 ? spotted.piece : undefined)[0]);
    if (shopping) closeQuick();
  }

  const job = jobs.find((j) => j.id === trying), tried = open && job?.state === "done" ? job.item : undefined;
  useEffect(() => {
    if (!tried) return;
    const timer = setTimeout(() => {
      closeQuick();
      hangOnRack([tried], true);
    }, ADMIRE);
    return () => clearTimeout(timer);
  }, [tried]);

  /** Nog niets om mee te zoeken: dan staan de manieren om te beginnen er. */
  const idle = found.kind === "start" || (found.kind === "note" && !text.trim() && !snap);
  const cell = (width - PAGE * 2 - space.sm * (COLS - 1)) / COLS, tip = closet && nudge(closet), added = many ? Object.keys(taken).length : 0;
  return (
    <>
      <View style={styles.head}>
        <Text style={[type.display, { flex: 1 }]} accessibilityRole="header">
          {trying ? "Even strijken" : own ? "Wat heb je al?" : "Wat wil je passen?"}
        </Text>
        <IconButton icon="close" accessibilityLabel="Sluiten" onPress={closeQuick} />
      </View>

      {trying ? (
        <Fitting job={job} onMore={() => setTrying(undefined)} />
      ) : (
        <>
          {!shopping && <View role="tablist" style={styles.switch}>
            {[false, true].map((mine) => (
              <Pressable
                key={String(mine)}
                accessibilityRole="tab"
                accessibilityState={{ selected: own === mine }}
                onPress={() => {
                  click();
                  setChoice(mine);
                }}
                style={[styles.side, own === mine && styles.sideOn]}
              >
                <Text style={[type.h3, own !== mine && { color: colors.muted }]}>{mine ? "Heb ik al" : "Eerst passen"}</Text>
              </Pressable>
            ))}
          </View>}

          <View style={styles.field}>
            {snap ? <Image source={{ uri: snap }} style={styles.snap} contentFit="cover" /> : <Icon name="search" size={20} color={colors.muted} weight="regular" />}
            <TextInput
              style={styles.input}
              value={text}
              onChangeText={onType}
              onSubmitEditing={() => submit(text)}
              placeholder={snap ? "Gezocht met je foto" : "Merk, link of code van het label"}
              placeholderTextColor={colors.muted}
              returnKeyType="search"
              autoCapitalize="none"
              autoCorrect={false}
              accessibilityLabel="Zoek kleding bij winkels, of plak een link"
            />
            {(text || snap) && (
              <Pressable accessibilityRole="button" accessibilityLabel="Zoeken wissen" onPress={clear} style={styles.inField}>
                <Icon name="close" size={18} color={colors.ink} weight="regular" />
              </Pressable>
            )}
            {!text && !snap && !idle && (
              <Pressable accessibilityRole="button" accessibilityLabel="Zoek met een foto" onPress={photograph} style={styles.inField}>
                <Icon name="camera" size={21} color={colors.ink} weight="regular" />
              </Pressable>
            )}
          </View>

          <ScrollView style={styles.body} contentContainerStyle={{ gap: space.lg, paddingBottom: insets.bottom + (added ? 96 : space.xl) }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}>
            {found.kind === "note" && idle && (
              <View style={styles.note}>
                <Text style={type.body}>{found.text}</Text>
              </View>
            )}
            {idle && (
              <Animated.View entering={FadeIn.duration(200)} style={{ gap: space.lg }}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Scan een label met de camera"
                  onPress={() => {
                    click();
                    closeQuick();
                    router.push({ pathname: "/scan", params: { place: own ? "kast" : "shop" } });
                  }}
                  style={({ pressed }) => [styles.scan, pressed && { transform: [{ scale: 0.98 }] }]}
                >
                  <Icon name="scan" size={26} color={colors.onInk} weight="regular" />
                  <Text style={[type.h3, { color: colors.onInk }]}>Scan een label</Text>
                </Pressable>
                <View style={{ flexDirection: "row", gap: space.md, marginTop: -space.xs }}>
                  <Way icon="camera" label="Foto" onPress={photograph} />
                  <Way icon="paste" label="Plak link" onPress={paste} />
                </View>
                {tip && !shopping && (
                  <View style={{ gap: 3, marginTop: space.xs }}>
                    <Text style={type.h2}>{tip.title}</Text>
                    <Text style={[type.body, { color: colors.muted }]}>{tip.text}</Text>
                  </View>
                )}
                <ChipRow wrap>
                  {closet && !shopping && basics(closet).slice(0, 4).map((b) => <Chip key={b} label={b} onPress={() => submit(b.toLowerCase())} />)}
                </ChipRow>
                {!shopping && <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    closeQuick();
                    router.push("/add-item");
                  }}
                  style={styles.plain}
                >
                  <Text style={type.link}>Een hele stapel? Maak foto&apos;s achter elkaar</Text>
                </Pressable>}
              </Animated.View>
            )}

            {!idle && !snap && !/^https?:/i.test(text) && !("exact" in found && found.exact) && (
              <ChipRow>
                {GENDERS.map((g) => (
                  <Chip
                    key={g.label}
                    label={g.label}
                    selected={gender === g.key}
                    onPress={() => {
                      setGender(g.key);
                      remember({ gender: g.key });
                      if (text.trim()) search({ query: text.trim(), gender: g.key });
                    }}
                  />
                ))}
              </ChipRow>
            )}
            {snap && found.kind !== "start" && spotted.pieces.length > 1 && (
              <ChipRow>
                {spotted.pieces.map((p) => (
                  <Chip key={p.piece} label={PIECE_LABELS[p.piece]} selected={p.piece === spotted.piece} onPress={() => choose(p)} />
                ))}
              </ChipRow>
            )}
            {snap && found.kind !== "start" && (
              <View style={styles.mine}>
                <Text style={[type.body, { flex: 1 }]}>{found.kind === "busy" ? "Zoeken met je foto…" : taken[mine!] ? "Je eigen foto wordt gestreken" : found.kind === "list" ? "Staat hij er niet tussen?" : "Hang hem op met je eigen foto"}</Text>
                {found.kind !== "busy" && !taken[mine!] && (
                  <Pressable accessibilityRole="button" onPress={takeSnap} style={({ pressed }) => [styles.small, pressed && { transform: [{ scale: 0.96 }] }]}>
                    <Text style={[type.h3, { color: colors.onInk }]}>Gebruik mijn foto</Text>
                  </Pressable>
                )}
              </View>
            )}

            {found.kind === "busy" && <Waiting cell={cell} />}
            {found.kind === "note" && !idle && (
              <View style={styles.note}>
                <Text style={type.body}>{found.text}</Text>
                {found.url && (
                  <Pressable accessibilityRole="link" onPress={() => openOutside(found.url!)} style={styles.plain}>
                    <Text style={type.link}>{found.label}</Text>
                  </Pressable>
                )}
              </View>
            )}
            {found.kind === "list" && (
              <View style={styles.grid}>
                {found.exact && <Text style={[type.body, styles.worn]}>{found.products.length > 1 ? "Dit is hem. Kies de winkel met de mooiste foto." : "Dit is hem."}</Text>}
                {found.products.map((p, i, all) => (
                  <Fragment key={p.url + i}>
                    {worn(p) && !(i > 0 && worn(all[i - 1])) && (
                      <Text style={[type.small, styles.worn, i > 0 && { marginTop: space.sm }]}>Gedragen op de foto. Vind ik er geen losse foto bij, dan knipt hij minder netjes uit.</Text>
                    )}
                    <Animated.View entering={FadeInDown.delay(Math.min(i, 9) * 32).duration(240)}>
                      <Tile product={p} width={cell} job={jobs.find((j) => j.id === taken[p.url])} taken={many && Boolean(taken[p.url])} onPress={() => take(p)} />
                    </Animated.View>
                  </Fragment>
                ))}
              </View>
            )}
          </ScrollView>

          {added > 0 && (
            <Animated.View entering={FadeInDown.springify().damping(18).stiffness(170).mass(1)} exiting={FadeOut.duration(120)} style={[styles.foot, { bottom: insets.bottom + space.md }]}>
              <Text style={[type.h3, { flex: 1, color: colors.onInk }]}>{added === 1 ? "1 stuk hangt zo" : `${added} stukken hangen zo`} {shopping ? "op proef" : "in je kast"}</Text>
              <Pressable accessibilityRole="button" onPress={closeQuick} style={({ pressed }) => [styles.ready, pressed && { transform: [{ scale: 0.96 }] }]}>
                <Text style={type.h3}>Klaar</Text>
              </Pressable>
            </Animated.View>
          )}
        </>
      )}
    </>
  );
}

/** Het gekozen stuk aan een hanger: eerst de winkelfoto, dan springt het uitgeknipte stuk tevoorschijn. */
function Fitting({ job, onMore }: { job?: Job; onMore: () => void }) {
  const failed = job?.state === "failed";
  return (
    <View style={styles.fitting}>
      <View pointerEvents="none" style={{ flex: 1, justifyContent: "center" }}>
        {job && <View style={{ alignSelf: "center" }}><JobTile job={job} width={230} /></View>}
      </View>
      <Text style={[type.body, { textAlign: "center", color: colors.muted }]}>{failed ? "Dat ging niet goed." : job?.state === "done" ? "Mooi. Op naar je rek." : "Hij hangt zo aan je rek, tussen je eigen kleren."}</Text>
      {failed && job && !job.item && <Button label="Nog eens proberen" icon="reanalyse" onPress={() => retryJob(job.id)} />}
      <Button label="Verder zoeken" variant="secondary" onPress={onMore} />
    </View>
  );
}

function Tile({ product, width, job, taken, onPress }: { product: Product; width: number; job?: Job; taken: boolean; onPress: () => void }) {
  const price = formatPrice({ price: product.price ?? null, currency: product.currency ?? null }), height = Math.round(width * 1.28);
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: taken }} accessibilityLabel={[product.title, price, product.source].filter(Boolean).join(", ")} onPress={onPress} style={({ pressed }) => [{ width, gap: 5 }, pressed && { transform: [{ scale: 0.96 }] }]}>
      <View style={[styles.tile, styles.shown, { height }]}>
        <Image source={{ uri: thumb(product.images[0], 420) }} style={StyleSheet.absoluteFill} contentFit="contain" transition={160} />
        {taken && (
          <Animated.View entering={ZoomIn.springify().damping(12).stiffness(190).mass(1)} style={styles.check}>
            {job && (job.state === "busy" || job.state === "waiting") ? <ActivityIndicator size="small" color={colors.onInk} /> : <Icon name={job?.state === "failed" ? "warning" : "check"} size={20} color={colors.onInk} weight="bold" />}
          </Animated.View>
        )}
      </View>
      <View>
        <Text style={[type.small, { color: colors.ink }]} numberOfLines={1}>
          {product.title}
        </Text>
        <Text style={type.tag} numberOfLines={1}>
          {[price, product.source].filter(Boolean).join(" · ")}
        </Text>
      </View>
    </Pressable>
  );
}

function Way({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [styles.way, pressed && { transform: [{ scale: 0.97 }] }]}>
      <Icon name={icon} size={22} color={colors.ink} weight="regular" />
      <Text style={type.h3}>{label}</Text>
    </Pressable>
  );
}

/** Lege vakken die rustig ademen tot de winkels antwoorden. */
function Waiting({ cell }: { cell: number }) {
  const glow = useSharedValue(1);
  useEffect(() => {
    glow.set(withRepeat(withTiming(0.45, { duration: 620 }), -1, true));
  }, [glow]);
  const style = useAnimatedStyle(() => ({ opacity: glow.value }));
  return (
    <Animated.View style={[styles.grid, style]} accessibilityLabel="Zoeken bij winkels">
      {Array.from({ length: 9 }, (_, i) => (
        <View key={i} style={[styles.tile, { width: cell, height: Math.round(cell * 1.28), marginBottom: 38 }]} />
      ))}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: space.md, marginBottom: -space.xs },
  switch: { flexDirection: "row", padding: 4, borderRadius: radius.card, backgroundColor: colors.surface },
  side: { flex: 1, height: 40, borderRadius: radius.card - 4, alignItems: "center", justifyContent: "center" },
  sideOn: { backgroundColor: colors.bg, boxShadow: "0 1px 4px rgba(17,17,17,0.12)" },
  field: { height: 54, flexDirection: "row", alignItems: "center", gap: space.sm, paddingLeft: space.lg, paddingRight: 5, borderRadius: radius.card, borderWidth: 1, borderColor: colors.ink },
  // De rand van het hele veld laat al zien waar je typt.
  input: { outlineStyle: "solid", outlineWidth: 0, flex: 1, minWidth: 0, height: "100%", fontFamily: fonts.bodyMedium, fontSize: 16, color: colors.ink },
  snap: { width: 34, height: 40, borderRadius: 6, marginLeft: -6 },
  inField: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  // Schuift door tot de randen van de lade.
  body: { flex: 1, marginHorizontal: -PAGE, paddingHorizontal: PAGE },
  grid: { flexDirection: "row", flexWrap: "wrap", columnGap: space.sm, rowGap: space.lg },
  worn: { width: "100%" },
  tile: { borderRadius: radius.card, backgroundColor: colors.surface, overflow: "hidden" },
  // Winkelfoto's zijn bijna altijd op wit; zo zie je geen balken.
  shown: { backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.line },
  check: { position: "absolute", right: 8, bottom: 8, width: 38, height: 38, borderRadius: 19, backgroundColor: colors.ink, alignItems: "center", justifyContent: "center" },
  scan: { minHeight: 60, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space.md, borderRadius: radius.card, backgroundColor: colors.ink },
  way: { flex: 1, minHeight: 54, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space.sm, borderRadius: radius.card, backgroundColor: colors.surface },
  note: { padding: space.lg, borderRadius: radius.card, backgroundColor: colors.surface, gap: space.xs },
  plain: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  mine: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 44 },
  small: { height: 44, paddingHorizontal: space.lg, borderRadius: radius.card, backgroundColor: colors.ink, alignItems: "center", justifyContent: "center" },
  foot: { position: "absolute", left: PAGE, right: PAGE, minHeight: 60, flexDirection: "row", alignItems: "center", gap: space.md, paddingLeft: space.lg, paddingRight: 8, borderRadius: radius.card, backgroundColor: colors.ink, boxShadow: "0 8px 24px rgba(17,17,17,0.24)" },
  ready: { height: 44, paddingHorizontal: space.lg, borderRadius: radius.card - 4, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center" },
  fitting: { flex: 1, alignItems: "stretch", gap: space.md, paddingBottom: space.xxl },
});
