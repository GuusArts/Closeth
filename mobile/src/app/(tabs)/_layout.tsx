import { Tabs } from "expo-router/tabs";
import { GlassTabBar } from "@/components/GlassTabBar";
import { colors } from "@/lib/theme";

export default function TabsLayout() {
  return (
    <Tabs
      tabBar={(props) => <GlassTabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg } }}
    >
      <Tabs.Screen name="index" options={{ title: "Kast" }} />
      <Tabs.Screen name="outfits" options={{ title: "Outfits" }} />
      <Tabs.Screen name="tryon" options={{ title: "Passen" }} />
      <Tabs.Screen name="profile" options={{ title: "Profiel" }} />
    </Tabs>
  );
}
