import { Feather } from "@expo/vector-icons";
import type { BottomTabBarProps } from "expo-router/tabs";
import type { ComponentProps } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { colors, TAB_BAR } from "@/lib/theme";
import { Glass } from "./Glass";

type IconName = ComponentProps<typeof Feather>["name"];

const ICONS: Record<string, IconName> = {
  index: "grid",
  outfits: "layers",
  tryon: "user-check",
  profile: "user",
};

/** Zwevende matglazen tabbalk met iconen; actieve tab krijgt een inktcirkel. */
export function GlassTabBar({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom: insets.bottom + TAB_BAR.gap }]}>
      <View style={styles.shadow}>
        <Glass intensity={40} tintOpacity={0.55} borderOpacity={0.7} radius={32} style={styles.bar}>
          <View role="tablist" style={styles.row}>
            {state.routes.map((route, index) => {
              const focused = index === state.index;
              const { options } = descriptors[route.key];
              const label = options.tabBarAccessibilityLabel ?? options.title ?? route.name;
              const onPress = () => {
                const event = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
                if (!focused && !event.defaultPrevented) navigateToTab(route.key);
              };
              return (
                <Pressable
                  key={route.key}
                  accessibilityRole="tab"
                  accessibilityLabel={label}
                  accessibilityState={{ selected: focused }}
                  onPress={onPress}
                  onLongPress={() => emitter.emit({ type: "tabLongPress", target: route.key })}
                  style={styles.tab}
                  hitSlop={4}
                >
                  <View style={[styles.iconWrap, focused && styles.iconActive]}>
                    <Feather
                      name={ICONS[route.name] ?? "circle"}
                      size={20}
                      color={focused ? colors.onInk : colors.muted}
                    />
                  </View>
                </Pressable>
              );
            })}
          </View>
        </Glass>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: 20, right: 20 },
  shadow: {
    borderRadius: 32,
    shadowColor: "#000",
    shadowOpacity: 0.08,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
    // Android tekent de schaduw alleen met een achtergrond; licht doorschijnend houdt het glaseffect.
    backgroundColor: Platform.OS === "android" ? "rgba(255,255,255,0.01)" : undefined,
  },
  bar: { height: TAB_BAR.height },
  row: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "space-around", paddingHorizontal: 8 },
  tab: { flex: 1, height: TAB_BAR.height, alignItems: "center", justifyContent: "center" },
  iconWrap: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  iconActive: { backgroundColor: colors.ink },
});
