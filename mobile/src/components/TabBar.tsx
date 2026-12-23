import type { BottomTabBarProps } from "expo-router/tabs";
import { router } from "expo-router";
import { Fragment, useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { click } from "@/lib/feel";
import { useIntake } from "@/lib/intake";
import { colors, fonts, TAB_BAR } from "@/lib/theme";
import { Icon, type IconName } from "./Icon";

const ICONS: Record<string, IconName> = { index: "wardrobe", outfits: "stack", shop: "shop", profile: "profile" };

/** Tabbalk als kast en stof: licht onder de groene rail, groen onder de lichte schermen. In het midden hang je iets nieuws op. */
export function TabBar({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const onRail = state.routes[state.index]?.name === "index";
  const bg = onRail ? colors.bg : colors.primary, on = onRail ? colors.primary : colors.onInk, off = onRail ? colors.muted : colors.onPrimaryMuted;
  const busy = useIntake().filter((j) => j.state === "busy" || j.state === "waiting").length;
  return (
    <View style={[styles.wrap, { backgroundColor: bg, paddingBottom: insets.bottom }]}>
      <View role="tablist" style={styles.row}>
        {state.routes.map((route, index) => {
          const focused = index === state.index;
          const label = descriptors[route.key].options.title ?? route.name;
          return (
            <Fragment key={route.key}>
              {index === 2 && (
                <View style={styles.tab}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={busy ? `Kleding ophangen, ${busy} bezig` : "Kleding ophangen"}
                    onPress={() => {
                      click();
                      router.push("/add-item");
                    }}
                    style={({ pressed }) => [styles.add, pressed && { transform: [{ scale: 0.92 }] }]}
                  >
                    <Icon name="add" size={28} color={colors.onInk} weight="bold" />
                    {busy > 0 && (
                      <View style={[styles.busy, { borderColor: bg }]}>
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
                  if (!focused && !event.defaultPrevented) navigateToTab(route.key);
                }}
                onLongPress={() => emitter.emit({ type: "tabLongPress", target: route.key })}
                style={styles.tab}
              >
                <Pop active={focused}>
                  <Icon name={ICONS[route.name] ?? "wardrobe"} size={24} weight={focused ? "bold" : "light"} color={focused ? on : off} />
                </Pop>
                <Text style={[styles.label, { color: focused ? on : off }]}>{label}</Text>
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
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: -2 * lift.value }, { scale: 1 + 0.08 * lift.value }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: 0, right: 0, bottom: 0 },
  row: { height: TAB_BAR.height, flexDirection: "row", paddingHorizontal: 12 },
  tab: { flex: 1, alignItems: "center", justifyContent: "center", gap: 3 },
  label: { fontFamily: fonts.bodySemi, fontSize: 12, lineHeight: 15 },
  add: { width: 56, height: 50, borderRadius: 18, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center" },
  busy: { position: "absolute", right: -7, top: -7, minWidth: 24, height: 24, paddingHorizontal: 5, borderRadius: 12, borderWidth: 2.5, backgroundColor: colors.smart, alignItems: "center", justifyContent: "center" },
  busyText: { fontFamily: fonts.monoMedium, fontSize: 12, lineHeight: 15, color: colors.onInk },
});
