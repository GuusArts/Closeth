import { Tabs } from "expo-router/tabs";
import { TabBar } from "@/components/TabBar";
import { colors } from "@/lib/theme";

export default function TabsLayout() {
  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg } }}
    >
      <Tabs.Screen name="index" options={{ title: "Rail" }} />
      <Tabs.Screen name="outfits" options={{ title: "Stapel" }} />
      <Tabs.Screen name="tryon" options={{ title: "Passen" }} />
      <Tabs.Screen name="profile" options={{ title: "Jij" }} />
    </Tabs>
  );
}
