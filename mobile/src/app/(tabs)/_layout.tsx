import { router } from "expo-router";
import { Tabs } from "expo-router/tabs";
import { useEffect } from "react";
import { TabBar } from "@/components/TabBar";
import { useUserId } from "@/lib/auth";
import { freshen } from "@/lib/freshen";
import { resumeIntake } from "@/lib/intake";
import { colors } from "@/lib/theme";

/** Staat Start er, dan zetten we de andere tabbladen een voor een klaar: zo is er geen wit scherm als je ze voor het eerst opent. */
const NEXT = ["/closet", "/rek", "/outfits", "/shop"] as const, AFTER = 1600, EACH = 450;

export default function TabsLayout() {
  const userId = useUserId();
  // Wat de vorige keer nog niet af was, gaat vanzelf verder.
  useEffect(() => {
    resumeIntake(userId).catch(() => undefined);
    freshen();
  }, [userId]);
  useEffect(() => {
    const timers = NEXT.map((href, i) => setTimeout(() => router.prefetch(href), AFTER + i * EACH));
    return () => timers.forEach(clearTimeout);
  }, []);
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
