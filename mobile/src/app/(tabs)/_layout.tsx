import { router, usePathname } from "expo-router";
import { Tabs } from "expo-router/tabs";
import { useEffect, useEffectEvent, useRef } from "react";
import { AppState } from "react-native";
import { TabBar } from "@/components/TabBar";
import { useUserId } from "@/lib/auth";
import { freshen } from "@/lib/freshen";
import { resumeIntake } from "@/lib/intake";
import { quickOpen } from "@/lib/quick";
import { colors } from "@/lib/theme";
import { isOutdated, startOver } from "@/lib/version";

/** Staat Start er, dan zetten we de andere tabbladen een voor een klaar: zo is er geen wit scherm als je ze voor het eerst opent. */
const NEXT = ["/closet", "/rek", "/outfits", "/shop"] as const, AFTER = 1600, EACH = 450;
/** Leg je de app zo lang weg, dan begin je daarna weer op Start. En na even weg kijken we of er een nieuwe versie is. */
const AWAY = 15 * 60_000, A_WHILE = 60_000;

export default function TabsLayout() {
  const userId = useUserId();
  // Wat de vorige keer nog niet af was, gaat vanzelf verder.
  useEffect(() => {
    resumeIntake(userId).catch(() => undefined);
    freshen();
  }, [userId]);
  const path = usePathname(), start = path === "/";
  // Alleen als Start echt in beeld is. Ligt er een ander scherm overheen, dan zou prefetch er een hele nieuwe app onder zetten,
  // die 1,6 s later weer hetzelfde doet, en zo door.
  const ready = useRef(new Set<string>());
  useEffect(() => {
    if (!start) return;
    const timers = NEXT.filter((href) => !ready.current.has(href)).map((href, i) =>
      setTimeout(() => {
        ready.current.add(href);
        router.prefetch(href);
      }, AFTER + i * EACH),
    );
    return () => timers.forEach(clearTimeout);
  }, [start]);
  const back = useEffectEvent((away: number) => {
    // Alleen vanaf een tabblad: midden in een stuk, een scan of het toevoegen blijf je waar je was.
    const tab = (NEXT as readonly string[]).includes(path);
    if (quickOpen() || !(start || (tab && away > AWAY))) return;
    if (tab) router.navigate("/");
    isOutdated().then((old) => old && !quickOpen() && startOver());
  });
  useEffect(() => {
    let left = 0;
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") left ||= Date.now();
      else {
        if (left && Date.now() - left > A_WHILE) back(Date.now() - left);
        left = 0;
      }
    });
    return () => sub.remove();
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
