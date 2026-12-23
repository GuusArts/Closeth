import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold } from "@expo-google-fonts/inter";
import { BricolageGrotesque_800ExtraBold } from "@expo-google-fonts/bricolage-grotesque";
import { DMMono_400Regular, DMMono_500Medium } from "@expo-google-fonts/dm-mono";
import { useFonts } from "expo-font";
import { Stack, router } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { Platform } from "react-native";
import { IconButton } from "@/components/IconButton";
import { AuthProvider, useAuth } from "@/lib/auth";
import { colors, fonts } from "@/lib/theme";

SplashScreen.preventAutoHideAsync();

// iOS en Android geven kopbalkknoppen zelf marge, de webversie niet.
const headerInset = Platform.OS === "web" ? { marginLeft: 16 } : undefined;

function RootNavigator() {
  const { session, loading } = useAuth();
  const [fontsLoaded] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    BricolageGrotesque_800ExtraBold,
    DMMono_400Regular,
    DMMono_500Medium,
  });

  const ready = fontsLoaded && !loading;
  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);
  if (!ready) return null;

  const loggedIn = Boolean(session);

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerShadowVisible: false,
        headerTintColor: colors.ink,
        headerTitleStyle: { fontFamily: fonts.display, fontSize: 20 },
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
            presentation: "modal",
          }}
        />
        <Stack.Screen name="wardrobe" options={{ title: "Alles wat er hangt" }} />
        <Stack.Screen name="log" options={{ title: "Draaglogboek" }} />
        <Stack.Screen name="item/[id]" options={{ title: "" }} />
        <Stack.Screen name="rondom" options={{ headerShown: false }} />
        <Stack.Screen name="outfit/new" options={{ title: "Zelf samenstellen" }} />
        <Stack.Screen name="outfit/generate" options={{ title: "Genereer met AI" }} />
        <Stack.Screen name="outfit/[id]" options={{ headerShown: false }} />
        <Stack.Screen name="tryon/[outfitId]" options={{ title: "Virtueel passen" }} />
        <Stack.Screen name="shop/index" options={{ title: "" }} />
        <Stack.Screen name="shop/[id]" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={!loggedIn}>
        <Stack.Screen name="login" options={{ headerShown: false }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <StatusBar style="dark" />
      <RootNavigator />
    </AuthProvider>
  );
}
