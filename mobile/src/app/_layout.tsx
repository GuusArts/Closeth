import { HankenGrotesk_400Regular, HankenGrotesk_500Medium, HankenGrotesk_600SemiBold } from "@expo-google-fonts/hanken-grotesk";
import { useFonts } from "expo-font";
import { Stack, router } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { Platform } from "react-native";
import { AlertHost } from "@/components/AlertHost";
import { IconButton } from "@/components/IconButton";
import { Oops } from "@/components/Oops";
import { QuickAdd } from "@/components/QuickAdd";
import { AuthProvider, useAuth } from "@/lib/auth";
import { colors, fonts, PAGE } from "@/lib/theme";

// Ook als je op een stuk begint (link, of opnieuw geladen in de browser) kun je terug naar het rek.
// Lukt een scherm niet, dan staat er wat je kunt doen.
export const unstable_settings = { anchor: "(tabs)", screenErrorBoundary: Oops };
export { Oops as ErrorBoundary };

SplashScreen.preventAutoHideAsync();

// iOS en Android geven kopbalkknoppen zelf marge, de webversie niet.
const headerInset = Platform.OS === "web" ? { marginLeft: PAGE } : undefined;

function RootNavigator() {
  const { session, loading } = useAuth();
  const [fontsLoaded] = useFonts({
    HankenGrotesk_400Regular,
    HankenGrotesk_500Medium,
    HankenGrotesk_600SemiBold,
  });

  // In een browser is de letter er al bijna (index.html haalt hem vooruit); daar hoeft het scherm niet op te wachten.
  const ready = (fontsLoaded || Platform.OS === "web") && !loading;
  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);
  if (!ready) return null;

  const loggedIn = Boolean(session);

  return (
    <>
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerShadowVisible: false,
        headerTintColor: colors.ink,
        headerTitleStyle: { fontFamily: fonts.bodySemi, fontSize: 17 },
        headerBackButtonDisplayMode: "minimal",
        headerTitleAlign: "center",
        headerLeft: ({ canGoBack }) =>
          canGoBack ? (
            <IconButton icon="back" accessibilityLabel="Terug" onPress={() => router.back()} style={headerInset} />
          ) : null,
        contentStyle: { backgroundColor: colors.bg },
      }}
    >
      <Stack.Protected guard={loggedIn}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="add-item"
          options={{
            headerShown: false,
            // Geen modal: je gaat van hier door naar een stuk of een winkel.
            animation: "slide_from_bottom",
          }}
        />
        <Stack.Screen name="scan" options={{ headerShown: false, animation: "slide_from_bottom", contentStyle: { backgroundColor: colors.ink } }} />
        <Stack.Screen name="profile" options={{ title: "Jij" }} />
        <Stack.Screen name="item/[id]" options={{ title: "" }} />
        <Stack.Screen name="outfit/[id]" options={{ headerShown: false }} />
        <Stack.Screen name="rondom" options={{ headerShown: false }} />
        <Stack.Screen name="tryon/index" options={{ title: "Passen op je foto" }} />
        <Stack.Screen name="tryon/[outfitId]" options={{ title: "Virtueel passen" }} />
        <Stack.Screen name="shop/browse" options={{ headerShown: false, animation: "slide_from_bottom" }} />
        <Stack.Screen name="shop/[id]" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={!loggedIn}>
        <Stack.Screen name="login" options={{ headerShown: false }} />
      </Stack.Protected>
    </Stack>
    {loggedIn && <QuickAdd />}
    </>
  );
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <StatusBar style="dark" />
      <RootNavigator />
      <AlertHost />
    </AuthProvider>
  );
}
