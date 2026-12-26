import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, { FadeIn, FadeInDown, FadeInLeft, FadeOut, StretchInX, useAnimatedProps, useAnimatedStyle, useSharedValue, withSpring, withTiming, ZoomIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import { Button } from "@/components/Button";
import { Icon, type IconName } from "@/components/Icon";
import { type CameraState, LabelCamera, type LabelCameraHandle } from "@/components/LabelCamera";
import { errorMessage, formatPrice } from "@/lib/api";
import { useUserId } from "@/lib/auth";
import { click, done, tick } from "@/lib/feel";
import { findProducts, readLink, thumb } from "@/lib/find";
import { grabPhoto } from "@/lib/grab";
import { hangPhotos, hangProduct } from "@/lib/intake";
import { type Fact, fibersOf, Gather, type Label, type Look, readLabel, wordsOf } from "@/lib/label";
import type { Product } from "@/lib/product";
import { openQuick } from "@/lib/quick";
import { colors, fonts, PAGE, radius, space, type } from "@/lib/theme";

/** Het kaartje onderaan, en de ruimte waar de draad van het zoekvenster naar het gaatje loopt. */
const TAG = 304, THREAD = 46, HEAD = 76, HOLE = 21;
/** Zoveel stemmen voordat we met een code gaan zoeken: twee keer goed gelezen, of drie keer bijna. */
const SURE = 4;
const KNOWN = ["bar", "style", "brand", "name", "price", "material"] as const;

interface Hits {
  products: Product[];
  /** Gevonden op de code: dan is het dit stuk, en niet iets wat erop lijkt. */
  exact: boolean;
}
interface Mark { key: string; x: number; y: number; w: number; h: number; turn: number }

/** Sla een label in beeld: Closeth leest merk, code, prijs en stof, zoekt het stuk erbij en hangt het op. */
export default function Scan() {
  const { place } = useLocalSearchParams<{ place?: string }>(), closet = place === "kast";
  const userId = useUserId();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const camera = useRef<LabelCameraHandle>(null);
  const [cam, setCam] = useState<CameraState>({});
  const [torch, setTorch] = useState(false);
  const [zoom, setZoom] = useState(false);
  const [label, setLabel] = useState<Label>({});
  const [marks, setMarks] = useState<Mark[]>([]);
  /** Waar nu op gezocht wordt, en wat niets opleverde. */
  const [asking, setAsking] = useState<string>();
  const [missed, setMissed] = useState<string[]>([]);
  const [trouble, setTrouble] = useState<string>();
  const [hits, setHits] = useState<Hits>();
  const [at, setAt] = useState(0);
  /** Staat het stuk in geen winkel, dan maak je een foto van het stuk zelf. */
  const [piece, setPiece] = useState(false);
  const [still, setStill] = useState<string>();
  /** Een foto van een label die je zelf koos; zolang die er ligt, leest de camera niet mee. */
  const [given, setGiven] = useState<string>();
  /** Wat er al hangt: true in je kast, false op proef. */
  const [hung, setHung] = useState<boolean[]>([]);
  const gather = useRef(new Gather()), tried = useRef(new Set<string>()), old = useRef<Label>(undefined), turn = useRef(0), busy = useRef(false);

  const top = insets.top + HEAD, foot = TAG + insets.bottom;
  const frame = { x: 28, y: top, w: width - 56, h: Math.max(150, height - top - foot - THREAD) };
  const reading = Boolean(cam.live) && !piece && !hits && !still && !given;
  const words = wordsOf(label), code = label.style ?? label.bar, some = Boolean(code || label.brand || label.price || label.material);

  /** Klaar voor het volgende label. */
  function again() {
    turn.current++;
    busy.current = false;
    gather.current = new Gather();
    setLabel({});
    setMarks([]);
    setAsking(undefined);
    setMissed([]);
    setTrouble(undefined);
    setHits(undefined);
    setAt(0);
    setPiece(false);
    setStill(undefined);
    setGiven(undefined);
  }

  /** Zoekt het stuk op, een voor een, tot er iets gevonden is. auto: uit zichzelf, dan telt alleen een echte treffer op de code. */
  async function lookUp(asks: string[], auto: boolean) {
    const mine = turn.current;
    busy.current = true;
    setTrouble(undefined);
    try {
      for (const ask of asks) {
        tried.current.add(ask);
        setAsking(ask);
        let found: Hits | undefined;
        if (/^https:/.test(ask)) {
          const product = await readLink(ask);
          if (product) found = { products: [product], exact: true };
        } else {
          const { products, code: known } = await findProducts({ query: ask });
          if (products.length && (known || !auto)) found = { products: products.slice(0, 8), exact: Boolean(known) };
        }
        if (mine !== turn.current) return;
        if (!found) continue;
        done();
        setHits(found);
        setAt(0);
        setMarks([]);
        setMissed([]);
        return;
      }
      setMissed((v) => [...new Set([...v, ...asks])]);
    } catch (err) {
      if (mine === turn.current) setTrouble(errorMessage(err));
    } finally {
      if (mine === turn.current) {
        busy.current = false;
        setAsking(undefined);
      }
    }
  }

  function onLook({ bars, lines }: Look) {
    // Steeds vaker zit achter het blokje een link met daarin hetzelfde nummer als onder de streepjes.
    const links = bars.flatMap((b) => b.text.match(/^https:\/\/\S+$/)?.[0] ?? []), inside = links.flatMap((l) => l.match(/\/01\/0?(\d{13})(?!\d)/)?.[1] ?? []);
    // Een nummer dat met een 2 begint, heeft de winkel zelf bedacht.
    const numbers = [...bars.filter((b) => /ean|upc/i.test(b.kind)).map((b) => b.text), ...inside].filter((n) => !/^2\d{11,12}$/.test(n));
    const extra = bars.filter((b) => !/ean|upc/i.test(b.kind) && !links.includes(b.text)).map((b) => ({ text: b.text, sure: 1, x: 0, y: 0, w: 0, h: 0 }));
    const one = readLabel([...lines, ...extra], numbers);
    gather.current.add(one);
    let next = gather.current.label();
    // Het label van wat er net is opgehangen, ligt vaak nog in beeld. Dat hoeft niet nog een keer.
    const before = old.current, facts = KNOWN.filter((k) => next[k] !== undefined);
    const same = before && facts.every((k) => before[k] === undefined || before[k] === next[k]) && (facts.length < 2 || facts.some((k) => before[k] === next[k]));
    if (same) next = {};
    else if (next.bar || next.style || next.brand) old.current = undefined;
    if (JSON.stringify(next) !== JSON.stringify(label)) {
      tick();
      setLabel(next);
    }
    const seen: Partial<Record<Fact, number>> = {};
    if (same) return setMarks([]);
    setMarks([...one.used].filter(([l]) => l.h > 0).map(([l, fact]) => ({ key: fact + (seen[fact] = (seen[fact] ?? 0) + 1), x: frame.x + l.x, y: frame.y + l.y, w: l.w, h: l.h, turn: Math.atan2(l.uy ?? 0, l.ux ?? 1) })));
    if (busy.current) return;
    const asks = [links.find((l) => !/\/01\/\d{13}/.test(l)), next.bar, ...gather.current.codes(SURE)].flatMap((c) => (c && !tried.current.has(c) ? [c] : []));
    if (asks.length) lookUp(asks, true);
  }

  /** Een foto van het label die je al had. */
  async function choose() {
    click();
    const got = await grabPhoto();
    if (!got?.photo || !camera.current) return got?.note ? setTrouble(got.note) : undefined;
    again();
    old.current = undefined;
    tried.current.clear();
    setGiven(got.photo);
    setAsking("je foto");
    const mine = turn.current, look = await camera.current.read(got.photo).catch(() => ({ bars: [], lines: [] }) as Look);
    if (mine !== turn.current) return;
    setAsking(undefined);
    if (!look.lines.length && !look.bars.length) return setTrouble("Op deze foto kan ik niets lezen. Probeer het label van dichterbij.");
    // Er is maar een beeld, dus dat telt meteen voor vol.
    // Pas na de derde keer zoeken, zodat de code meteen meedoet.
    for (const last of [false, false, true]) {
      busy.current = !last;
      onLook(look);
    }
    setMarks([]);
  }

  function typeIt() {
    leave();
    openQuick(code ? { query: code } : {}, closet ? "kast" : "shop");
  }
  async function shoot() {
    click();
    const photo = await camera.current?.snap().catch(() => undefined);
    if (photo) setStill(photo);
    else setTrouble("De foto is niet gelukt. Probeer het nog eens.");
  }
  function hang(owned: boolean) {
    const facts = { title: label.brand && words, brand: label.brand, price: label.price, currency: label.currency, materials: label.material ? fibersOf(label.material) : undefined };
    if (hits) hangProduct(userId, hits.products[at], owned, facts);
    else if (still) hangPhotos(userId, [[still]], owned, facts);
    else return;
    done();
    setHung((v) => [...v, owned]);
    old.current = label;
    again();
  }
  const leave = () => (router.canGoBack() ? router.back() : router.replace("/"));
  /** Naar waar het laatste stuk nu hangt. */
  function finish() {
    if (!hung.length) return leave();
    if (router.canDismiss()) router.dismissAll();
    router.navigate(hung[hung.length - 1] ? "/closet" : "/shop");
  }

  // Aan alleen de streepjes herkent bijna geen winkel iets; dan is de tekst erboven aan de beurt.
  const lost = missed.length > 0 && (label.style ? missed.includes(label.style) : Boolean(label.brand) || Boolean(cam.blind));
  const status = asking
    ? `Zoeken op ${/^https:/.test(asking) ? "de link van het label" : asking}…`
    : trouble
      ? undefined
      : lost
        ? `Geen winkel hier kent ${label.style && missed.includes(label.style) ? label.style : "dit label"}. Een foto van het stuk kan altijd.`
        : missed.length > 0 && !label.style
          ? "Houd ook de tekst op het label in beeld."
          : undefined;
  const last = hung[hung.length - 1];
  const tip = piece || still ? "Leg of houd het stuk vrij in beeld" : hung.length ? `${hung.length === 1 ? "Hangt" : `${hung.length} stukken hangen`} ${last ? "in je kast" : "op proef"}. Volgende label?` : closet ? "Voor in je kast" : "Eerst op proef";
  const both = (
    <View style={styles.pair}>
      <Button label={closet ? "In mijn kast" : "Op proef"} style={styles.half} onPress={() => hang(closet)} />
      <Button label={closet ? "Op proef" : "In mijn kast"} variant="secondary" style={styles.half} onPress={() => hang(!closet)} />
    </View>
  );
  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <LabelCamera ref={camera} window={frame} reading={reading} torch={torch} zoom={zoom} onLook={onLook} onState={(s) => setCam((v) => ({ ...v, ...s }))} />
      {still && <Image source={{ uri: still }} style={StyleSheet.absoluteFill} contentFit="cover" />}

      {!cam.refused && !still && (
        <View pointerEvents="none" style={[styles.frame, { left: frame.x, top: frame.y, width: frame.w, height: frame.h }, piece && { borderColor: "transparent", boxShadow: "none" }]}>
          <Corner style={{ left: -2, top: -2, borderLeftWidth: 3, borderTopWidth: 3, borderTopLeftRadius: radius.card }} />
          <Corner style={{ right: -2, top: -2, borderRightWidth: 3, borderTopWidth: 3, borderTopRightRadius: radius.card }} />
          <Corner style={{ left: -2, bottom: -2, borderLeftWidth: 3, borderBottomWidth: 3, borderBottomLeftRadius: radius.card }} />
          <Corner style={{ right: -2, bottom: -2, borderRightWidth: 3, borderBottomWidth: 3, borderBottomRightRadius: radius.card }} />
        </View>
      )}
      {given && !still && !piece && <Image source={{ uri: given }} style={[styles.given, { left: frame.x, top: frame.y, width: frame.w, height: frame.h }]} contentFit="contain" transition={160} />}
      {reading && marks.map(({ key, ...m }) => <Found key={key} {...m} />)}
      {cam.refused && !still && !given && (
        <View style={[styles.wait, styles.dark, { top: frame.y, height: frame.h }]}>
          <Icon name="scan" size={72} color={colors.onInkMuted} weight="light" />
        </View>
      )}
      {!cam.live && !cam.refused && <ActivityIndicator style={[styles.wait, { top: frame.y, height: frame.h }]} color={colors.onInk} />}

      <View style={[styles.head, { top: insets.top + space.md }]}>
        <Round icon="close" label="Sluiten" onPress={finish} />
        <Animated.Text key={tip} entering={FadeIn.duration(220)} style={styles.tip} numberOfLines={2}>
          {tip}
        </Animated.Text>
        {cam.zoom && !still && !hung.length && <Round text={zoom ? "1×" : "2×"} label={zoom ? "Verder weg" : "Dichterbij"} onPress={() => setZoom(!zoom)} />}
        {cam.torch && !still && <Round icon="torch" on={torch} label={torch ? "Lampje uit" : "Lampje aan"} onPress={() => setTorch(!torch)} />}
        {hung.length > 0 && (
          <Animated.View entering={ZoomIn.springify().damping(13).stiffness(190).mass(1)}>
            <Pressable accessibilityRole="button" onPress={finish} style={({ pressed }) => [styles.ready, pressed && { transform: [{ scale: 0.95 }] }]}>
              <Text style={type.h3}>Klaar</Text>
            </Pressable>
          </Animated.View>
        )}
      </View>

      <View style={[styles.tag, { height: foot, paddingBottom: insets.bottom + space.md }]}>
        <View style={styles.hole} />
        {hits ? (
          <Slide key="gevonden">
            <Result hits={hits} at={at} onPick={setAt} label={label} onWrong={again} />
            {both}
          </Slide>
        ) : still ? (
          <Slide key="foto">
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={type.h2}>Mooi. Waar hangt hij?</Text>
              <Text style={[type.body, { color: colors.muted }]}>{some ? `Van het label gaat mee: ${[label.brand, formatPrice({ price: label.price ?? null, currency: label.currency ?? null }), label.material].filter(Boolean).join(", ") || code}.` : "Ik knip hem uit en strijk hem glad."}</Text>
              <Pressable accessibilityRole="button" onPress={() => setStill(undefined)} style={styles.link}>
                <Text style={type.link}>Opnieuw</Text>
              </Pressable>
            </View>
            {both}
          </Slide>
        ) : piece ? (
          <Slide key="stuk">
            <View style={{ gap: 3 }}>
              <Text style={type.h2}>Nu het stuk zelf</Text>
              <Text style={[type.body, { color: colors.muted }]}>{some ? "Wat ik op het label las, gaat mee." : "Van voren, met alle randen in beeld."}</Text>
              {trouble && <Text style={type.small}>{trouble}</Text>}
            </View>
            <View style={styles.shoot}>
              <Pressable accessibilityRole="button" onPress={() => setPiece(false)} style={styles.link}>
                <Text style={type.link}>Terug</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Foto maken" onPress={shoot} style={({ pressed }) => [styles.shutter, pressed && { transform: [{ scale: 0.92 }] }]}>
                <View style={styles.dot} />
              </Pressable>
              <View style={{ width: 52 }} />
            </View>
          </Slide>
        ) : (
          <Slide key="lezen">
            <View style={{ flex: 1, gap: space.sm }}>
              {some ? <Facts label={label} words={words} /> : <Start cam={cam} asking={asking} more={hung.length > 0} />}
              {some && (status || trouble) && (
                <Text style={type.small} numberOfLines={2}>
                  {status ?? trouble}
                </Text>
              )}
              {trouble && !some && <Text style={type.small}>{trouble}</Text>}
            </View>
            {some && (
              <Animated.View entering={FadeInDown.duration(220)} style={styles.pair}>
                {code && !missed.includes(code) ? (
                  <Button label="Zoek dit stuk" icon="search" loading={Boolean(asking)} style={styles.half} onPress={() => lookUp([code], false)} />
                ) : (
                  words && !missed.includes(words) && <Button label="Zoek op naam" icon="search" loading={Boolean(asking)} style={styles.half} onPress={() => lookUp([words], false)} />
                )}
                {!cam.refused && <Button label="Foto van het stuk" variant={lost && !asking ? "primary" : "secondary"} style={styles.half} onPress={() => { setGiven(undefined); setPiece(true); }} />}
              </Animated.View>
            )}
            <View style={styles.other}>
              <Pressable accessibilityRole="button" onPress={typeIt} style={styles.link}>
                <Text style={type.link}>Typ de code</Text>
              </Pressable>
              {given && !cam.refused && (
                <Pressable accessibilityRole="button" onPress={again} style={styles.link}>
                  <Text style={type.link}>Met de camera</Text>
                </Pressable>
              )}
              {Platform.OS === "web" && (
                <Pressable accessibilityRole="button" onPress={choose} style={styles.link}>
                  <Text style={type.link}>Kies een foto</Text>
                </Pressable>
              )}
            </View>
          </Slide>
        )}
      </View>
      {!still && !cam.refused && <TagThread width={width} from={frame.y + frame.h} to={height - foot + HOLE} left={frame.x + 34} taut={Boolean(hits || code)} />}
    </View>
  );
}

const Slide = ({ children }: { children: ReactNode }) => (
  <Animated.View entering={FadeInDown.duration(240)} style={{ flex: 1, gap: space.md }}>
    {children}
  </Animated.View>
);
const Corner = ({ style }: { style: object }) => <View style={[styles.corner, style]} />;

function Round({ icon, text, label, on, onPress }: { icon?: IconName; text?: string; label: string; on?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: on }}
      onPress={() => {
        click();
        onPress();
      }}
      style={({ pressed }) => [styles.round, on && { backgroundColor: colors.ink }, pressed && { transform: [{ scale: 0.94 }] }]}
    >
      {icon ? <Icon name={icon} size={21} color={on ? colors.onInk : colors.ink} weight={on ? "fill" : "regular"} /> : <Text style={type.h3}>{text}</Text>}
    </Pressable>
  );
}

/** Nog niets gelezen: wat je moet doen, en de eerste keer hoe ver het laden is. */
function Start({ cam, asking, more }: { cam: CameraState; asking?: string; more: boolean }) {
  const loading = !cam.ready && !cam.blind, part = cam.loaded ?? 0;
  const bar = useSharedValue(0);
  useEffect(() => {
    bar.set(withTiming(part, { duration: 240 }));
  }, [part, bar]);
  const style = useAnimatedStyle(() => ({ width: `${bar.value * 100}%` }));
  const text = cam.refused
    ? cam.refused === "denied"
      ? "De camera mag nog niet. Zet hem aan bij Instellingen, Apps, Safari, Camera. Een foto van het label kiezen kan ook."
      : "Hier is geen camera te vinden. Kies een foto van het label, of typ de code."
    : cam.blind
      ? "Richt op de streepjescode, of typ de code die op het label staat."
      : "Merk, code, prijs en stof lees ik zelf. Daarna zoek ik het stuk erbij.";
  return (
    <>
      <Text style={type.h2}>{asking ? "Ik lees je foto" : cam.refused ? "Zonder camera kan het ook" : more ? "Richt op het volgende label" : "Richt op het label"}</Text>
      <Text style={[type.body, { color: colors.muted }]}>{text}</Text>
      {loading && (
        <Animated.View exiting={FadeOut.duration(180)} style={{ gap: 6, marginTop: space.xs }}>
          <View style={styles.bar}>
            <Animated.View style={[styles.fill, style]} />
          </View>
          <Text style={type.small}>{`Lezen klaarzetten, ${Math.round(part * 100)}%. Dit hoeft maar een keer.`}</Text>
        </Animated.View>
      )}
    </>
  );
}

/** Wat er op het label staat, regel voor regel op het kaartje gedrukt. */
function Facts({ label, words }: { label: Label; words?: string }) {
  const named = label.name && label.brand && label.name.toLowerCase() !== label.brand.toLowerCase() ? words : undefined;
  const rows: [string, string | undefined][] = [
    ["Merk", label.brand],
    ["Stuk", named],
    ["Code", label.style ?? label.bar],
    ["Prijs", formatPrice({ price: label.price ?? null, currency: label.currency ?? null })],
    ["Stof", label.material],
  ];
  return (
    <View>
      {rows.map(([name, value]) =>
        value ? (
          <Animated.View key={name} entering={FadeInLeft.duration(260)} style={styles.fact} accessible accessibilityLabel={`${name}: ${value}`}>
            <Text style={[type.small, { width: 48 }]}>{name}</Text>
            <Text style={[type.h3, { flex: 1 }]} numberOfLines={1}>
              {value}
            </Text>
          </Animated.View>
        ) : null,
      )}
    </View>
  );
}

/** Het stuk dat bij het label hoort, met de foto van een winkel. */
function Result({ hits, at, onPick, label, onWrong }: { hits: Hits; at: number; onPick: (n: number) => void; label: Label; onWrong: () => void }) {
  const product = hits.products[at], online = formatPrice({ price: product.price ?? null, currency: product.currency ?? null }), here = formatPrice({ price: label.price ?? null, currency: label.currency ?? null });
  return (
    <View style={styles.result}>
      <Animated.View key={product.url} entering={ZoomIn.springify().damping(15).stiffness(180).mass(1)} style={styles.photo}>
        <Image source={{ uri: thumb(product.images[0], 480) }} style={StyleSheet.absoluteFill} contentFit="contain" transition={160} />
      </Animated.View>
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
          <Text style={[type.h2, { flex: 1 }]}>{hits.exact ? "Dit is hem" : "Is het deze?"}</Text>
          <Pressable accessibilityRole="button" onPress={onWrong} hitSlop={12}>
            <Text style={type.link}>Nee</Text>
          </Pressable>
        </View>
        <Text style={type.bodyMedium} numberOfLines={2}>
          {product.title}
        </Text>
        <Text style={type.small} numberOfLines={2}>
          {here && online && here !== online ? `Hier ${here}, bij ${product.source ?? "een webshop"} ${online}` : [here ?? online, product.source].filter(Boolean).join(", ")}
        </Text>
        {hits.products.length > 1 && (
          <View style={styles.others}>
            {hits.products.slice(0, 4).map((p, i) => (
              <Pressable key={p.url + i} accessibilityRole="button" accessibilityLabel={`Kies ${p.title}, ${p.source ?? ""}`} accessibilityState={{ selected: i === at }} onPress={() => onPick(i)} style={[styles.choice, i === at && { borderColor: colors.ink, borderWidth: 2 }]}>
                <Image source={{ uri: thumb(p.images[0], 160) }} style={StyleSheet.absoluteFill} contentFit="contain" />
              </Pressable>
            ))}
          </View>
        )}
      </View>
    </View>
  );
}

/** Een gelezen regel kleurt rood, als met een markeerstift, en dat schuift mee als je beweegt. */
function Found({ x, y, w, h, turn }: Omit<Mark, "key">) {
  const px = useSharedValue(x), py = useSharedValue(y), pw = useSharedValue(w), a = useSharedValue(turn);
  useEffect(() => {
    const soft = { duration: 180 };
    px.set(withTiming(x, soft));
    py.set(withTiming(y, soft));
    pw.set(withTiming(w, soft));
    a.set(withTiming(turn, soft));
  }, [x, y, w, turn, px, py, pw, a]);
  const style = useAnimatedStyle(() => ({ left: px.value - pw.value / 2, top: py.value - h / 2 - 2, width: pw.value, transform: [{ rotate: `${a.value}rad` }] }));
  return (
    <Animated.View pointerEvents="none" exiting={FadeOut.duration(260)} style={[styles.mark, { height: h + 4 }, style]}>
      <Animated.View entering={StretchInX.duration(260)} style={styles.ink} />
    </Animated.View>
  );
}

const MovingPath = Animated.createAnimatedComponent(Path);
/** De rode draad van het zoekvenster door het gaatje van het kaartje. Hij trekt strak zodra we weten welk stuk het is. */
function TagThread({ width, from, to, left, taut }: { width: number; from: number; to: number; left: number; taut: boolean }) {
  const pull = useSharedValue(0);
  useEffect(() => {
    pull.set(withSpring(taut ? 1 : 0, { damping: 9, stiffness: 120, mass: 0.8 }));
  }, [taut, pull]);
  const mid = width / 2, len = to - from;
  const line = (k: number) => {
    "worklet";
    return [-1, 1]
      .map((side) => {
        const x = mid + side * (mid - left), drop = 0.9 - 0.62 * k;
        return `M${x} ${from}C${x - side * 6} ${from + len * drop} ${mid + side * (60 - 40 * k)} ${to - len * (0.02 + 0.3 * k)} ${mid} ${to}`;
      })
      .join("");
  };
  const moving = useAnimatedProps(() => ({ d: line(pull.value) }));
  return (
    <Svg width={width} height={to + 4} style={styles.thread} pointerEvents="none" accessible={false}>
      <MovingPath d={line(0)} animatedProps={moving} fill="none" stroke={colors.thread} strokeWidth={2.5} strokeLinecap="round" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.ink, overflow: "hidden" },
  frame: { position: "absolute", borderRadius: radius.card, boxShadow: "0 0 0 2000px rgba(17,17,17,0.5)" },
  corner: { position: "absolute", width: 30, height: 30, borderColor: colors.onInk },
  wait: { position: "absolute", left: 0, right: 0 },
  given: { position: "absolute", borderRadius: radius.card, backgroundColor: colors.ink },
  dark: { alignItems: "center", justifyContent: "center" },
  mark: { position: "absolute" },
  ink: { flex: 1, borderRadius: 5, backgroundColor: "rgba(228,0,43,0.24)" },
  head: { position: "absolute", left: PAGE, right: PAGE, flexDirection: "row", alignItems: "center", gap: space.sm },
  round: { width: 48, height: 48, borderRadius: radius.card, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center" },
  tip: { flex: 1, marginLeft: space.xs, fontFamily: fonts.bodySemi, fontSize: 16, lineHeight: 21, color: colors.onInk, textShadowColor: "rgba(0,0,0,0.6)", textShadowRadius: 6 },
  ready: { height: 48, paddingHorizontal: space.lg, borderRadius: radius.card, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center" },
  tag: { position: "absolute", left: 0, right: 0, bottom: 0, paddingTop: 44, paddingHorizontal: PAGE, backgroundColor: colors.bg, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet },
  hole: { position: "absolute", top: HOLE - 9, alignSelf: "center", left: "50%", marginLeft: -9, width: 18, height: 18, borderRadius: 9, backgroundColor: colors.ink, borderWidth: 3, borderColor: colors.surfaceAlt },
  thread: { position: "absolute", left: 0, top: 0 },
  fact: { minHeight: 26, flexDirection: "row", alignItems: "center", gap: space.sm },
  pair: { flexDirection: "row", gap: space.sm },
  half: { flex: 1, paddingHorizontal: space.sm },
  other: { flexDirection: "row", justifyContent: "center", gap: space.xl, marginTop: -space.xs },
  link: { minHeight: 40, justifyContent: "center", alignSelf: "flex-start" },
  bar: { height: 4, borderRadius: 2, backgroundColor: colors.surfaceAlt, overflow: "hidden" },
  fill: { height: 4, borderRadius: 2, backgroundColor: colors.ink },
  shoot: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  shutter: { width: 80, height: 80, borderRadius: 40, borderWidth: 4, borderColor: colors.ink, alignItems: "center", justifyContent: "center" },
  dot: { width: 62, height: 62, borderRadius: 31, backgroundColor: colors.ink },
  result: { flex: 1, flexDirection: "row", gap: space.lg },
  photo: { width: 124, borderRadius: radius.card, borderWidth: 1, borderColor: colors.line, overflow: "hidden", backgroundColor: colors.bg },
  others: { flexDirection: "row", gap: 6, marginTop: space.sm },
  choice: { width: 40, height: 50, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.line, overflow: "hidden", backgroundColor: colors.bg },
});
