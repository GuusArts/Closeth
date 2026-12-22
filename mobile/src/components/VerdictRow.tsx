import { useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { errorMessage } from "@/lib/api";
import { setVerdict, type Verdict } from "@/lib/daily";
import { colors, space, type } from "@/lib/theme";
import type { ClothingItem, Taste } from "@/lib/types";
import { Button } from "./Button";
import { Chip } from "./Chip";

interface Props {
  items: ClothingItem[];
  taste: Taste[];
  onChange: () => Promise<void> | void;
}

const key = (ids: string[]) => [...ids].sort().join();

/** Wat vind jij ervan? Closeth onthoudt het en bedenkt er de volgende outfits mee. */
export function VerdictRow({ items, taste, onChange }: Props) {
  const [picking, setPicking] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const ids = items.map((i) => i.id);
  const mine = taste.find((t) => key(t.item_ids) === key(ids))?.verdict;
  const never = taste.filter((t) => t.verdict === "never" && t.item_ids.every((id) => ids.includes(id)));
  const nameOf = (id: string) => (items.find((i) => i.id === id)?.name ?? "stuk").toLowerCase();
  if (items.length < 2) return null;

  async function change(list: string[], verdict: Verdict | null) {
    setBusy(true);
    try {
      await setVerdict(list, verdict);
      setPicking(null);
      await onChange();
    } catch (err) {
      Alert.alert("Bewaren mislukt", errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const toggle = (id: string) => setPicking((p) => (p!.includes(id) ? p!.filter((x) => x !== id) : [...p!, id]));
  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <Chip label="Mooi" selected={mine === "like"} onPress={() => !busy && change(ids, mine === "like" ? null : "like")} />
        <Chip label="Niet mooi" selected={mine === "dislike"} onPress={() => !busy && change(ids, mine === "dislike" ? null : "dislike")} />
        <Chip
          label="Nooit samen"
          selected={picking !== null}
          // Bij twee stukken is er niets te kiezen.
          onPress={() => setPicking(picking ? null : ids.length === 2 ? ids : [])}
        />
      </View>

      {picking && (
        <View style={styles.pick}>
          <Text style={type.h3}>Welke stukken wil je nooit meer samen zien?</Text>
          <View style={styles.row}>
            {items.map((i) => (
              <Chip key={i.id} label={i.name ?? "Kledingstuk"} selected={picking.includes(i.id)} onPress={() => toggle(i.id)} />
            ))}
          </View>
          <Button label="Nooit meer samen" onPress={() => change(picking, "never")} loading={busy} disabled={picking.length < 2} />
        </View>
      )}

      {never.map((t) => (
        <View key={key(t.item_ids)} style={styles.never}>
          <Text style={[type.small, { flex: 1, color: colors.ink }]}>Nooit samen: {t.item_ids.map(nameOf).join(" en ")}</Text>
          <Pressable accessibilityRole="button" hitSlop={14} disabled={busy} onPress={() => change(t.item_ids, null)}>
            <Text style={styles.undo}>mag weer</Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.md },
  row: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  pick: { gap: space.md, padding: space.lg, borderRadius: 16, borderWidth: 2, borderStyle: "dashed", borderColor: colors.accent },
  never: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 32 },
  undo: { ...type.eyebrow, color: colors.ink, textDecorationLine: "underline" },
});
