import { Feather } from "@expo/vector-icons";
import { Tabs } from "expo-router/tabs";
import type { ComponentProps } from "react";
import type { ColorValue } from "react-native";
import { colors, fonts } from "@/lib/theme";

type IconName = ComponentProps<typeof Feather>["name"];

function icon(name: IconName) {
  return function TabIcon({ color, size }: { color: ColorValue; size: number }) {
    return <Feather name={name} size={size - 2} color={color as string} />;
  };
}

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.line },
        tabBarLabelStyle: { fontFamily: fonts.bodyMedium, fontSize: 11 },
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Kast", tabBarIcon: icon("grid") }} />
      <Tabs.Screen name="outfits" options={{ title: "Outfits", tabBarIcon: icon("layers") }} />
      <Tabs.Screen name="tryon" options={{ title: "Passen", tabBarIcon: icon("user-check") }} />
      <Tabs.Screen name="profile" options={{ title: "Profiel", tabBarIcon: icon("user") }} />
    </Tabs>
  );
}
