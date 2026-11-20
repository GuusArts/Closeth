// Ontwerptokens: gelijk aan het Closeth-ontwerpcanvas.
export const colors = {
  bg: "#F7F5F2",
  surface: "#FFFFFF",
  ink: "#16161A",
  muted: "#5F5F66",
  line: "#E6E2DC",
  accent: "#2747D9",
  onAccent: "#FFFFFF",
  accentSoft: "#E8ECFC",
  danger: "#B42318",
  success: "#1F7A4D",
} as const;

export const fonts = {
  heading: "SpaceGrotesk_700Bold",
  headingSemi: "SpaceGrotesk_600SemiBold",
  body: "Inter_400Regular",
  bodyMedium: "Inter_500Medium",
  bodySemi: "Inter_600SemiBold",
} as const;

export const radius = { card: 16, chip: 999, button: 14, sm: 10 } as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

export const type = {
  title: { fontFamily: fonts.heading, fontSize: 28, lineHeight: 34, color: colors.ink },
  h2: { fontFamily: fonts.headingSemi, fontSize: 20, lineHeight: 26, color: colors.ink },
  h3: { fontFamily: fonts.headingSemi, fontSize: 16, lineHeight: 22, color: colors.ink },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: colors.ink },
  bodyMedium: { fontFamily: fonts.bodyMedium, fontSize: 15, lineHeight: 22, color: colors.ink },
  small: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.muted },
  label: { fontFamily: fonts.bodySemi, fontSize: 12, lineHeight: 16, color: colors.muted },
} as const;
