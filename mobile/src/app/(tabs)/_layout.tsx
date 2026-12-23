import { Tabs } from "expo-router/tabs";
import { useEffect } from "react";
import { TabBar } from "@/components/TabBar";
import { useUserId } from "@/lib/auth";
import { resumeIntake } from "@/lib/intake";
import { colors } from "@/lib/theme";

export default function TabsLayout() {
  const userId = useUserId();
  // Wat de vorige keer nog niet af was, gaat vanzelf verder.
  useEffect(() => {
    resumeIntake(userId).catch(() => undefined);
  }, [userId]);
  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg } }}
    >
      <Tabs.Screen name="index" options={{ title: "Rek" }} />
      <Tabs.Screen name="outfits" options={{ title: "Outfits" }} />
      <Tabs.Screen name="shop" options={{ title: "Winkel" }} />
      <Tabs.Screen name="profile" options={{ title: "Jij" }} />
    </Tabs>
  );
}
