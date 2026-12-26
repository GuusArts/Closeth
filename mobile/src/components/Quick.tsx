import { Pressable, StyleSheet, Text, View } from "react-native";
import { click } from "@/lib/feel";
import { colors, PAGE, space, type } from "@/lib/theme";
import { Icon, type IconName } from "./Icon";

export const QUICK = 100;

/** Een paar dingen die je erbij kunt doen, op een rij: een tekening en een woord. */
export function QuickRow({ items }: { items: { icon: IconName; label: string; /** Voor wie het scherm laat voorlezen. */ say: string; onPress: () => void }[] }) {
  return (
    <View style={styles.row}>
      {items.map(({ icon, label, say, onPress }) => (
        <Pressable
          key={icon}
          accessibilityRole="button"
          accessibilityLabel={say}
          onPress={() => {
            click();
            onPress();
          }}
          style={({ pressed }) => [styles.item, pressed && { transform: [{ scale: 0.94 }] }]}
        >
          <Icon name={icon} size={26} color={colors.ink} weight="regular" />
          <Text style={[type.small, { color: colors.ink }]} numberOfLines={1}>
            {label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { height: QUICK, flexDirection: "row", alignItems: "center", paddingHorizontal: PAGE - space.sm },
  item: { flex: 1, height: 76, alignItems: "center", justifyContent: "center", gap: 7 },
});
