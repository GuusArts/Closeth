import { StyleSheet, Text, View } from "react-native";
import { colors, fonts } from "@/lib/theme";
import { Glass } from "./Glass";
import { Icon } from "./Icon";

interface Props {
  /** Winkelnaam; zonder naam staat er "Online". */
  source?: string | null;
  /** Ligt op een foto: matglas i.p.v. zacht goud. */
  onImage?: boolean;
  compact?: boolean;
}

/** Label dat aangeeft dat een stuk uit een online winkel komt (niet in je kast). */
export function ShopBadge({ source, onImage, compact }: Props) {
  const label = compact ? "Online" : source ? `Online · ${source}` : "Online";
  const inner = (
    <View style={styles.row}>
      <Icon name="shop" size={12} color={colors.accent} weight="fill" />
      <Text style={styles.text} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
  if (onImage) return <Glass style={styles.pad}>{inner}</Glass>;
  return <View style={[styles.pad, styles.soft]}>{inner}</View>;
}

const styles = StyleSheet.create({
  pad: { alignSelf: "flex-start", paddingHorizontal: 10, paddingVertical: 5, maxWidth: 220 },
  soft: { backgroundColor: colors.accentSoft, borderRadius: 999 },
  row: { flexDirection: "row", alignItems: "center", gap: 5 },
  text: { fontFamily: fonts.bodySemi, fontSize: 11, color: colors.ink, flexShrink: 1 },
});
