import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button } from "@/components/Button";
import { signupOpen, supabase } from "@/lib/supabase";
import { colors, fonts, radius, space, type } from "@/lib/theme";

/** Supabase meldt fouten in het Engels. */
function explain(code: string | undefined): string {
  if (code === "invalid_credentials") return "Dit e-mailadres en wachtwoord horen niet bij elkaar.";
  if (code === "user_already_exists" || code === "email_exists") return "Dit e-mailadres heeft al een account. Log in.";
  if (code === "weak_password") return "Kies een langer of minder bekend wachtwoord.";
  if (code === "email_address_invalid" || code === "validation_failed") return "Dit e-mailadres klopt niet.";
  if (code === "signup_disabled") return "Nieuwe accounts staan uit.";
  if (code?.startsWith("over_")) return "Te vaak geprobeerd. Wacht even en probeer het opnieuw.";
  return "Inloggen lukt nu niet. Controleer je internet en probeer het opnieuw.";
}

export default function Login() {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    signupOpen().then(setOpen);
  }, []);

  async function submit() {
    setLoading(true);
    setMessage(null);
    const creds = { email: email.trim(), password };
    const { data, error } =
      mode === "signin" ? await supabase.auth.signInWithPassword(creds) : await supabase.auth.signUp(creds);
    setLoading(false);
    if (error) {
      setMessage({ text: explain(error.code), error: true });
    } else if (mode === "signup" && !data.session) {
      setMessage({ text: "Check je mail om je account te bevestigen.", error: false });
    }
  }

  return (
    <SafeAreaView style={styles.root}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.inner}>
        <View style={styles.brand}>
          <Text style={styles.logo} accessibilityRole="header">
            Closeth
          </Text>
          <Text style={[type.body, { color: colors.muted }]}>
            Al je kleren aan één rek, en elke dag een outfit die klopt.
          </Text>
        </View>

        <View style={styles.form}>
          <View style={styles.field}>
            <Text style={type.bodyMedium} nativeID="email-label">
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
            <Text style={type.bodyMedium} nativeID="password-label">
              Wachtwoord
            </Text>
            <TextInput
              accessibilityLabelledBy="password-label"
              style={styles.input}
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              returnKeyType="go"
              onSubmitEditing={() => email && password.length >= 6 && submit()}
              autoComplete={mode === "signin" ? "current-password" : "new-password"}
              placeholder="Minimaal 6 tekens"
              placeholderTextColor={colors.muted}
            />
          </View>

          {message && (
            <Text style={[type.small, { color: message.error ? colors.danger : colors.ink }]}>{message.text}</Text>
          )}

          <Button
            label={mode === "signin" ? "Inloggen" : "Account aanmaken"}
            onPress={submit}
            loading={loading}
            disabled={!email || password.length < 6}
          />
          {open && (
            <Button
              variant="ghost"
              label={mode === "signin" ? "Nog geen account? Registreer" : "Al een account? Log in"}
              onPress={() => {
                setMode(mode === "signin" ? "signup" : "signin");
                setMessage(null);
              }}
            />
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  inner: { flex: 1, paddingHorizontal: space.xl, paddingVertical: space.xxl, justifyContent: "center", gap: space.xxxl },
  brand: { gap: space.sm },
  logo: { fontFamily: fonts.bodySemi, fontSize: 48, lineHeight: 54, letterSpacing: -1.8, color: colors.ink },
  form: { gap: space.lg },
  field: { gap: space.sm },
  input: {
    height: 54,
    borderRadius: radius.card,
    backgroundColor: colors.surface,
    paddingHorizontal: space.lg,
    fontFamily: fonts.body,
    fontSize: 16,
    color: colors.ink,
  },
});
