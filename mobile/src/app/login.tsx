import { useState } from "react";
import { KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button } from "@/components/Button";
import { supabase } from "@/lib/supabase";
import { colors, fonts, radius, space, type } from "@/lib/theme";

export default function Login() {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  async function submit() {
    setLoading(true);
    setMessage(null);
    const creds = { email: email.trim(), password };
    const { data, error } =
      mode === "signin" ? await supabase.auth.signInWithPassword(creds) : await supabase.auth.signUp(creds);
    setLoading(false);
    if (error) {
      setMessage({ text: error.message, error: true });
    } else if (mode === "signup" && !data.session) {
      setMessage({ text: "Check je mail om je account te bevestigen.", error: false });
    }
  }

  return (
    <SafeAreaView style={styles.root}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.inner}>
        <View style={styles.brand}>
          <Text style={type.eyebrow}>Persoonlijke kledingkast</Text>
          <Text style={styles.logo} accessibilityRole="header">
            Closeth
          </Text>
          <Text style={styles.tagline}>Je kast, slimmer.</Text>
          <View style={styles.rule} />
          <Text style={[type.body, { color: colors.muted }]}>
            Al je kleding op één plek. Stel outfits samen, laat ze voorstellen en pas ze digitaal.
          </Text>
        </View>

        <View style={styles.form}>
          <View style={styles.field}>
            <Text style={type.label} nativeID="email-label">
              E-mailadres
            </Text>
            <TextInput
              accessibilityLabelledBy="email-label"
              style={styles.input}
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              placeholder="naam@voorbeeld.nl"
              placeholderTextColor={colors.muted}
            />
          </View>
          <View style={styles.field}>
            <Text style={type.label} nativeID="password-label">
              Wachtwoord
            </Text>
            <TextInput
              accessibilityLabelledBy="password-label"
              style={styles.input}
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoComplete={mode === "signin" ? "current-password" : "new-password"}
              placeholder="Minimaal 6 tekens"
              placeholderTextColor={colors.muted}
            />
          </View>

          {message && (
            <Text style={[type.small, { color: message.error ? colors.danger : colors.success }]}>{message.text}</Text>
          )}

          <Button
            label={mode === "signin" ? "Inloggen" : "Account aanmaken"}
            onPress={submit}
            loading={loading}
            disabled={!email || password.length < 6}
            size="lg"
          />
          <Button
            variant="ghost"
            label={mode === "signin" ? "Nog geen account? Registreer" : "Al een account? Log in"}
            onPress={() => {
              setMode(mode === "signin" ? "signup" : "signin");
              setMessage(null);
            }}
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  inner: { flex: 1, paddingHorizontal: space.xl, paddingVertical: space.xxl, justifyContent: "center", gap: space.xxxl },
  brand: { gap: space.sm },
  logo: { fontFamily: fonts.display, fontSize: 56, lineHeight: 58, letterSpacing: -1, color: colors.ink, marginTop: space.sm },
  tagline: { fontFamily: fonts.displayItalic, fontSize: 26, lineHeight: 30, color: colors.inkSoft },
  rule: { width: 32, height: 1, backgroundColor: colors.primary, marginVertical: space.md },
  form: { gap: space.lg },
  field: { gap: space.sm },
  input: {
    height: 54,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    paddingHorizontal: space.xl,
    fontFamily: fonts.body,
    fontSize: 16,
    color: colors.ink,
  },
});
