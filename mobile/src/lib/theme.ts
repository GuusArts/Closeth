// Ontwerptokens: gelijk aan het Closeth-ontwerpcanvas.
import type { TextStyle } from "react-native";

export const colors = {
  bg: "#F5F2ED", // warm ivoor
  surface: "#FFFFFF",
  surfaceAlt: "#EDE8E1",
  ink: "#121212",
  inkSoft: "#2B2B2B",
  onInk: "#FFFFFF",
  muted: "#6B645C", // tekst, voldoet aan 4.5:1 op bg
  line: "#E2DCD3", // haarlijnen
  // Split-complementair palet: groen (168 graden) met de twee buren van zijn tegenpool,
  // terracotta (18) en pruim (318). Elke kleur heeft een vaste betekenis.
  primary: "#1E4840", // doen: knoppen, keuzes, actief tabblad
  primarySoft: "#DFECE9",
  smart: "#743962", // bedacht door Closeth: herkenning, score, uitleg
  smartSoft: "#F3E8EF",
  accent: "#C2653D", // aandacht: tips, verbeterpunten, winkel; alleen iconen, niet voor tekst
  accentText: "#8E4829",
  accentSoft: "#F7E6DE",
  danger: "#9F2A1D",
  dangerSoft: "#F6E4E0",
  success: "#2F6B4A",
  overlay: "rgba(18,18,18,0.62)",
} as const;

export const fonts = {
  display: "InstrumentSerif_400Regular",
  displayItalic: "InstrumentSerif_400Regular_Italic",
  body: "Inter_400Regular",
  bodyMedium: "Inter_500Medium",
  bodySemi: "Inter_600SemiBold",
} as const;

export const radius = { card: 20, chip: 999, button: 999, sm: 12, input: 16, hero: 28 } as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;

/** Horizontale paginamarge. */
export const PAGE = space.xl;

/** Hoogte en afstand van de zwevende tabbalk (zonder safe-area). */
export const TAB_BAR = { height: 64, gap: 12 } as const;

const microLabel: TextStyle = {
  fontFamily: fonts.bodySemi,
  fontSize: 11,
  lineHeight: 14,
  letterSpacing: 1.6,
  textTransform: "uppercase",
  color: colors.muted,
};

export const type = {
  /** Schermtitel in serif. */
  title: { fontFamily: fonts.display, fontSize: 40, lineHeight: 42, letterSpacing: -0.5, color: colors.ink },
  /** Grote serif, bv. outfitnaam op detailpagina. */
  display: { fontFamily: fonts.display, fontSize: 30, lineHeight: 33, letterSpacing: -0.3, color: colors.ink },
  /** Serif tussenkop / outfitnaam in kaarten. */
  h2: { fontFamily: fonts.display, fontSize: 24, lineHeight: 27, letterSpacing: -0.2, color: colors.ink },
  h3: { fontFamily: fonts.bodySemi, fontSize: 15, lineHeight: 21, color: colors.ink },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: colors.ink },
  bodyMedium: { fontFamily: fonts.bodyMedium, fontSize: 15, lineHeight: 22, color: colors.ink },
  small: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.muted },
  /** Kleine kapitalen-label voor secties en formuliervelden. */
  label: microLabel,
  /** Regel boven een titel, bv. "48 STUKKEN · HERFST". */
  eyebrow: microLabel,
} satisfies Record<string, TextStyle>;
