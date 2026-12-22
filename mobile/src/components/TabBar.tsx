import type { BottomTabBarProps } from "expo-router/tabs";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors, fonts, TAB_BAR } from "@/lib/theme";
import { Icon, type IconName } from "./Icon";

const ICONS: Record<string, IconName> = { index: "wardrobe", outfits: "stack", tryon: "tryon", profile: "profile" };

/** Tabbalk als kast en stof: licht onder de groene rail, groen onder de lichte schermen. */
export function TabBar({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const onRail = state.routes[state.index]?.name === "index";
  const bg = onRail ? colors.bg : colors.primary, on = onRail ? colors.primary : colors.onInk, off = onRail ? colors.muted : colors.onPrimaryMuted;
  return (
    <View style={[styles.wrap, { backgroundColor: bg, paddingBottom: insets.bottom }]}>
      <View role="tablist" style={styles.row}>
        {state.routes.map((route, index) => {
          const focused = index === state.index;
          const label = descriptors[route.key].options.title ?? route.name;
          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityLabel={label}
              accessibilityState={{ selected: focused }}
              onPress={() => {
                const event = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
                if (!focused && !event.defaultPrevented) navigateToTab(route.key);
              }}
              onLongPress={() => emitter.emit({ type: "tabLongPress", target: route.key })}
              style={styles.tab}
            >
              <Icon name={ICONS[route.name] ?? "wardrobe"} size={24} weight={focused ? "bold" : "light"} color={focused ? on : off} />
              <Text style={[styles.label, { color: focused ? on : off }]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: 0, right: 0, bottom: 0 },
  row: { height: TAB_BAR.height, flexDirection: "row", paddingHorizontal: 12 },
  tab: { flex: 1, alignItems: "center", justifyContent: "center", gap: 3 },
  label: { fontFamily: fonts.bodySemi, fontSize: 12, lineHeight: 15 },
});
