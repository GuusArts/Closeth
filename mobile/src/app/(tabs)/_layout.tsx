import { Tabs } from "expo-router/tabs";
import { useEffect } from "react";
import { TabBar } from "@/components/TabBar";
import { useUserId } from "@/lib/auth";
import { freshen } from "@/lib/freshen";
import { resumeIntake } from "@/lib/intake";
import { colors } from "@/lib/theme";

export default function TabsLayout() {
  const userId = useUserId();
  // Wat de vorige keer nog niet af was, gaat vanzelf verder.
  useEffect(() => {
    resumeIntake(userId).catch(() => undefined);
    freshen();
  }, [userId]);
  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg } }}
    >
      <Tabs.Screen name="index" options={{ title: "Start" }} />
      {/* Geen knop onderin: TabBar laat hem weg, want href: null zou je hier naar Start terugsturen. */}
      <Tabs.Screen name="rek" options={{ title: "Rek" }} />
      <Tabs.Screen name="closet" options={{ title: "Kast" }} />
      <Tabs.Screen name="outfits" options={{ title: "Outfits" }} />
      <Tabs.Screen name="shop" options={{ title: "Shoppen" }} />
    </Tabs>
  );
}
