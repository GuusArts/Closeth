import { useState } from "react";
import { type GestureResponderEvent, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View, type ViewStyle } from "react-native";
import Svg, { Path } from "react-native-svg";
import { errorMessage, type Stroke, wipeItem } from "@/lib/api";
import { done, tick } from "@/lib/feel";
import { colors, PAGE, radius, space, type } from "@/lib/theme";
import type { ClothingItem } from "@/lib/types";
import { Button } from "./Button";
import { Cutout } from "./Cutout";
import { IconButton } from "./IconButton";
import { Sheet } from "./Sheet";

/** Halve dikte van de veeg op je scherm. */
const BRUSHES = [
  { r: 9, label: "Dunne veeg" },
  { r: 20, label: "Dikke veeg" },
];
/** Meer vegen neemt de server niet aan (_shared/cnn/wipe.ts). */
const MAX_STROKES = 80, MAX_NUMBERS = 8000;

/** Een veeg in schermpunten vanaf de hoek van de uitsnede; from is waar die hoek op je scherm ligt. */
interface Wipe extends Stroke { from: [number, number] }

const lineOf = ({ at }: Stroke) => `M${at[0]} ${at[1]}${at.length > 2 ? "" : "l0.01 0"}${at.slice(2).map((v, i) => (i % 2 ? ` ${v}` : `L${v}`)).join("")}`;

/** Je uitsnede groot, om met je vinger weg te vegen wat er niet bij hoort: een sok, een hand, een hoekje vloer. */
export function WipeSheet({ item, open, onClose, onWiped }: { item: ClothingItem; open: boolean; onClose: () => void; onWiped: () => void }) {
  return (
    <Sheet open={open} onClose={onClose}>
      {open && item.cutout_path && <Wiper item={item} onWiped={onWiped} />}
    </Sheet>
  );
}

function Wiper({ item, onWiped }: { item: ClothingItem; onWiped: () => void }) {
  const window = useWindowDimensions(), box = Math.min(window.width, 560) - PAGE * 2, tall = Math.min(box * 1.15, window.height * 0.52);
  const ratio = item.cutout_ratio || 0.8, width = Math.min(box - space.xl, (tall - space.xl) * ratio), height = width / ratio;
  const left = (box - width) / 2, top = (tall - height) / 2;
  const [wipes, setWipes] = useState<Wipe[]>([]);
  const [drawing, setDrawing] = useState(false);
  const [brush, setBrush] = useState(1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const full = wipes.length >= MAX_STROKES || wipes.reduce((n, w) => n + w.at.length, 0) >= MAX_NUMBERS;

  function start({ nativeEvent: e }: GestureResponderEvent) {
    if (full) return;
    const x = e.locationX - left, y = e.locationY - top;
    tick();
    setError(undefined);
    setDrawing(true);
    setWipes((now) => [...now, { r: BRUSHES[brush].r, at: [round(x), round(y)], from: [e.pageX - x, e.pageY - y] }]);
  }
  function move({ nativeEvent: e }: GestureResponderEvent) {
    if (!drawing || full) return;
    setWipes((now) => {
      const last = now[now.length - 1], x = round(e.pageX - last.from[0]), y = round(e.pageY - last.from[1]);
      const [px, py] = last.at.slice(-2);
      return Math.hypot(x - px, y - py) < 2.5 ? now : [...now.slice(0, -1), { ...last, at: [...last.at, x, y] }];
    });
  }
  async function save() {
    setSaving(true);
    setError(undefined);
    try {
      await wipeItem(item.id, wipes.map(({ r, at }) => ({ r: r / width, at: at.map((v) => Math.round((v / width) * 1e4) / 1e4) })));
      done();
      onWiped();
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  }

  return (
    <>
      <View style={{ gap: 2 }}>
        <Text style={type.h2} accessibilityRole="header">
          Veeg iets weg
        </Text>
        <Text style={[type.small, error && { color: colors.danger }]}>{error ?? "Veeg met je vinger over wat er niet bij hoort"}</Text>
      </View>
      <View
        style={[styles.stage, { width: box, height: tall }, still]}
        accessible
        accessibilityLabel="Je kledingstuk, veeg eroverheen om iets weg te halen"
        onStartShouldSetResponder={() => !saving}
        onResponderTerminationRequest={() => false}
        onResponderGrant={start}
        onResponderMove={move}
        onResponderRelease={() => setDrawing(false)}
        onResponderTerminate={() => setDrawing(false)}
      >
        <View style={[styles.under, { left, top }]}>
          <Cutout item={item} width={width} height={height} />
        </View>
        <Svg width={box} height={tall} viewBox={`${-left} ${-top} ${box} ${tall}`} style={styles.under}>
          {wipes.map((w, i) => {
            // Onder je vinger is de veeg rood; laat je los, dan is het weg.
            const now = drawing && i === wipes.length - 1;
            return <Path key={i} d={lineOf(w)} fill="none" stroke={now ? colors.thread : colors.surface} strokeOpacity={now ? 0.45 : 1} strokeWidth={w.r * 2} strokeLinecap="round" strokeLinejoin="round" />;
          })}
        </Svg>
      </View>
      <View style={styles.row}>
        {BRUSHES.map((b, i) => (
          <Pressable
            key={b.label}
            accessibilityRole="radio"
            accessibilityLabel={b.label}
            accessibilityState={{ checked: i === brush }}
            onPress={() => {
              tick();
              setBrush(i);
            }}
            style={[styles.brush, i === brush && { borderColor: colors.ink }]}
          >
            <View style={{ width: b.r + 3, height: b.r + 3, borderRadius: radius.round, backgroundColor: colors.ink }} />
          </Pressable>
        ))}
        {wipes.length > 0 && !saving && <IconButton icon="undo" accessibilityLabel="Laatste veeg terug" size={52} onPress={() => setWipes((now) => now.slice(0, -1))} />}
        <Button label="Bewaar" onPress={save} loading={saving} disabled={!wipes.length} style={{ flex: 1 }} />
      </View>
    </>
  );
}

const round = (v: number) => Math.round(v * 10) / 10;
/** Op het web mag de pagina niet meeschuiven of tekst selecteren terwijl je veegt. */
const still = Platform.OS === "web" ? ({ touchAction: "none", userSelect: "none", cursor: "crosshair" } as unknown as ViewStyle) : undefined;

const styles = StyleSheet.create({
  stage: { alignSelf: "center", borderRadius: radius.card, overflow: "hidden", backgroundColor: colors.surface },
  under: { position: "absolute", pointerEvents: "none" },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm },
  brush: { width: 52, height: 52, borderRadius: radius.card, borderWidth: 1.5, borderColor: "transparent", backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
});
