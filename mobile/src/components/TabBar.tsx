import type { BottomTabBarProps } from "expo-router/tabs";
import { Fragment, useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { click } from "@/lib/feel";
import { useIntake } from "@/lib/intake";
import { openQuick } from "@/lib/quick";
import { colors, fonts, radius, TAB_BAR } from "@/lib/theme";
import { Icon, type IconName } from "./Icon";

const ICONS: Record<string, IconName> = { index: "home", closet: "closet", outfits: "stack", shop: "bag" };

/** Tabbalk met in het midden de knop om overal snel iets op te hangen. */
export function TabBar({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  // Bij Shoppen hangt de plus iets op proef, overal anders in je kast.
  const here = state.routes[state.index]?.name, shopping = here === "shop";
  // Het rek hoort bij Start: het heeft geen eigen knop, en Start brengt je terug.
  const tabs = state.routes.filter((r) => ICONS[r.name]);
  const busy = useIntake().filter((j) => j.state === "busy" || j.state === "waiting").length;
  return (
    <View style={[styles.wrap, { paddingBottom: insets.bottom }]}>
      <View role="tablist" style={styles.row}>
        {tabs.map((route, index) => {
          const on = route.key === state.routes[state.index]?.key, focused = on || (route.name === "index" && here === "rek");
          const label = descriptors[route.key].options.title ?? route.name;
          return (
            <Fragment key={route.key}>
              {index === 2 && (
                <View style={styles.tab}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${shopping ? "Iets op proef hangen" : "Iets in je kast hangen"}${busy ? `, ${busy} bezig` : ""}`}
                    onPress={() => {
                      click();
                      openQuick({}, shopping ? "shop" : "kast");
                    }}
                    style={({ pressed }) => [styles.add, pressed && { transform: [{ scale: 0.92 }] }]}
                  >
                    <Icon name="add" size={22} color={colors.onInk} weight="bold" />
                    {busy > 0 && (
                      <View style={styles.busy}>
                        <Text style={styles.busyText}>{busy}</Text>
                      </View>
                    )}
                  </Pressable>
                </View>
              )}
              <Pressable
                accessibilityRole="tab"
                accessibilityLabel={label}
                accessibilityState={{ selected: focused }}
                onPress={() => {
                  const event = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
                  if (!on && !event.defaultPrevented) navigateToTab(route.key);
                }}
                onLongPress={() => emitter.emit({ type: "tabLongPress", target: route.key })}
                style={styles.tab}
              >
                <Pop active={focused}>
                  <Icon name={ICONS[route.name] ?? "wardrobe"} size={24} weight={focused ? "fill" : "regular"} color={focused ? colors.ink : colors.muted} />
                </Pop>
                <Text style={[styles.label, focused && { fontFamily: fonts.bodySemi, color: colors.ink }]}>{label}</Text>
              </Pressable>
            </Fragment>
          );
        })}
      </View>
    </View>
  );
}

/** Het gekozen icoon veert even op. */
function Pop({ active, children }: { active: boolean; children: React.ReactNode }) {
  const lift = useSharedValue(active ? 1 : 0);
  useEffect(() => {
    lift.value = withSpring(active ? 1 : 0, { damping: 9, stiffness: 220, mass: 0.6 });
  }, [active, lift]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: -1 * lift.value }, { scale: 1 + 0.06 * lift.value }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: colors.bg, borderTopWidth: 1, borderColor: colors.line },
  row: { height: TAB_BAR.height, flexDirection: "row", paddingHorizontal: 12 },
  tab: { flex: 1, alignItems: "center", justifyContent: "center", gap: 3 },
  label: { fontFamily: fonts.bodyMedium, fontSize: 12, lineHeight: 15, color: colors.muted },
  add: { width: 48, height: 44, borderRadius: radius.card, backgroundColor: colors.ink, alignItems: "center", justifyContent: "center" },
  busy: { position: "absolute", right: -8, top: -8, minWidth: 22, height: 22, paddingHorizontal: 5, borderRadius: 11, borderWidth: 2, borderColor: colors.bg, backgroundColor: colors.thread, alignItems: "center", justifyContent: "center" },
  busyText: { fontFamily: fonts.bodySemi, fontSize: 12, lineHeight: 15, color: colors.onInk },
});
