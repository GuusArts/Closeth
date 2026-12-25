// Ontwerptokens. Wit, betongrijs en zwart; de rode draad en je kleren zijn de enige kleur.
import type { TextStyle } from "react-native";

export const colors = {
  bg: "#FFFFFF",
  surface: "#F2F2F0", // vlak: kaarten, velden, de baan achter je outfit
  surfaceAlt: "#E5E5E2", // vlak op een vlak
  line: "#E2E2DF", // scheidingslijnen
  ink: "#111111", // tekst, roedes, hoofdknop
  inkSoft: "#3C3C3A",
  muted: "#686864", // rustige tekst, 5:1 op een vlak
  onInk: "#FFFFFF",
  onInkMuted: "#AFAFAA",
  thread: "#E4002B", // de draad: score, vastgezet, aandacht. Nooit voor een gewone knop
  threadText: "#C20025", // hetzelfde rood voor kleine tekst
  danger: "#A3001F",
  overlay: "rgba(17,17,17,0.62)",
} as const;

export const fonts = {
  body: "HankenGrotesk_400Regular",
  bodyMedium: "HankenGrotesk_500Medium",
  bodySemi: "HankenGrotesk_600SemiBold",
} as const;

/** Drie rondingen: klein voor plaatjes, gewoon voor knoppen en kaarten, rond voor stippen. */
export const radius = { sm: 8, card: 14, sheet: 24, round: 999 } as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;

/** Horizontale paginamarge. */
export const PAGE = 20;

/** Hoogte van de tabbalk (zonder safe-area). */
export const TAB_BAR = { height: 60 } as const;

export const type = {
  /** Schermtitel. */
  title: { fontFamily: fonts.bodySemi, fontSize: 32, lineHeight: 37, letterSpacing: -0.9, color: colors.ink },
  /** Grote kop, bv. outfitnaam op detailpagina. */
  display: { fontFamily: fonts.bodySemi, fontSize: 26, lineHeight: 31, letterSpacing: -0.6, color: colors.ink },
  /** Tussenkop. */
  h2: { fontFamily: fonts.bodySemi, fontSize: 19, lineHeight: 25, letterSpacing: -0.3, color: colors.ink },
  h3: { fontFamily: fonts.bodySemi, fontSize: 15, lineHeight: 21, color: colors.ink },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: colors.ink },
  bodyMedium: { fontFamily: fonts.bodyMedium, fontSize: 15, lineHeight: 21, color: colors.ink },
  small: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.muted },
  /** Naam of aantal aan de rand van een rij: klein, want je kleren zijn waar het om gaat. */
  tag: { fontFamily: fonts.bodyMedium, fontSize: 11, lineHeight: 15, color: colors.muted },
  /** Onderstreepte tekst waar je op kunt tikken. */
  link: { fontFamily: fonts.bodySemi, fontSize: 15, lineHeight: 21, color: colors.ink, textDecorationLine: "underline" },
} satisfies Record<string, TextStyle>;
