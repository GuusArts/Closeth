// Een vriendelijk zetje als er nog weinig hangt: wat mist er, en waar zoek je dan op?
import { GROUPS, SPOTS, type Spot } from "./rack";

type Piece = { category?: string | null };

export interface Nudge {
  title: string;
  text: string;
  /** Een regel, voor onder het rek. */
  short: string;
  /** Wat er op de knop staat, en waar die naar zoekt. */
  label: string;
  query?: string;
}

/** Vanaf zoveel stukken valt er genoeg te kiezen en houden we op met zeuren. */
const ENOUGH = 14;
/** Wat er het eerst bij moet: zonder boven en onder is er geen outfit. */
const ORDER: Spot[] = ["top", "bottom", "shoes", "coat", "acc"];
const NONE: Record<Spot, Nudge> = {
  top: { title: "Er hangt nog niets voor bovenaan", text: "Welke trui of welk shirt draag jij het meest? Begin daarmee.", short: "Nog geen trui of shirt. Hang er een op", label: "Zoek een trui", query: "trui" },
  bottom: { title: "Leuk, maar nog geen broek", text: "Zonder broek krijg ik geen outfit rond. Welke trek jij meestal aan?", short: "Nog geen broek. Hang er een bij", label: "Zoek een broek", query: "jeans" },
  shoes: { title: "Je loopt nog op blote voeten", text: "Hang je lievelingsschoenen erbij, dan is je outfit af.", short: "Nog op blote voeten. Zet er schoenen bij", label: "Zoek schoenen", query: "sneakers" },
  coat: { title: "Er hangt nog geen jas", text: "Welke pak jij als je de deur uit gaat? Dan reken ik hem mee als het koud is.", short: "Nog geen jas. Hang er een bij", label: "Zoek een jas", query: "jas" },
  acc: { title: "Bijna compleet", text: "Een muts, tas of riem maakt het net af.", short: "Nog geen muts of tas. Maak het af", label: "Zoek een muts", query: "muts" },
};
const ONE: Partial<Record<Spot, Nudge>> = {
  top: { title: "Eén stuk voor bovenaan", text: "Daar ben je snel op uitgekeken. Hang er nog een paar bij, dan valt er iets te kiezen.", short: "Nog maar één trui of shirt. Hang er een bij", label: "Zoek een shirt", query: "t-shirt" },
  bottom: { title: "Eén broek is wat weinig", text: "Met een tweede heb je meteen twee keer zoveel outfits.", short: "Nog maar één broek. Hang er een bij", label: "Zoek een broek", query: "broek" },
  shoes: { title: "Eén paar schoenen?", text: "Er staat vast nog meer in de gang. Zet ze erbij.", short: "Nog maar één paar schoenen. Zet er meer bij", label: "Zoek schoenen", query: "schoenen" },
};
const count = (items: Piece[], spot: Spot) => items.filter((i) => GROUPS[spot].categories.includes(i.category ?? "")).length;

/** Wat er nu het meest mist; null als er genoeg hangt. */
export function nudge(items: Piece[]): Nudge | null {
  if (items.length === 0) {
    return { title: "Wat is het hier nog leeg", text: "Zoek iets op dat je al hebt. Ik haal de mooiste foto uit de winkel, strijk hem en hang hem voor je op.", short: "Hang je eerste stuk op", label: "Hang je eerste stuk op" };
  }
  if (items.length >= ENOUGH) return null;
  // Een jurk is boven en onder tegelijk.
  const dressed = items.some((i) => i.category === "dress");
  const none = ORDER.find((spot) => count(items, spot) === 0 && !(spot === "bottom" && dressed));
  if (none) return NONE[none];
  const one = ORDER.find((spot) => ONE[spot] && count(items, spot) === 1 && !(spot === "bottom" && dressed));
  if (one) return ONE[one]!;
  return { title: "Ik zie nog best wat lege hangers", text: "Hang er nog een paar stukken bij, dan verras ik je vaker met iets nieuws.", short: "Nog wat lege hangers. Hang er iets bij", label: "Hang iets op" };
}

/** Dingen die bijna iedereen heeft, om zo aan te tikken. Wat je het minst hebt staat voorop. */
const BASICS: Record<Spot, string[]> = {
  top: ["Wit T-shirt", "Zwarte hoodie", "Grijze trui", "Overhemd"],
  bottom: ["Blauwe jeans", "Zwarte broek", "Chino"],
  shoes: ["Witte sneakers", "Zwarte laarzen"],
  coat: ["Winterjas", "Spijkerjas", "Bomberjack"],
  acc: ["Muts", "Riem", "Rugzak"],
};
export function basics(items: Piece[], max = 7): string[] {
  const spots = [...SPOTS].sort((a, b) => count(items, a) - count(items, b) || ORDER.indexOf(a) - ORDER.indexOf(b));
  const out: string[] = [];
  for (let round = 0; round < 4; round++) for (const spot of spots) if (BASICS[spot][round]) out.push(BASICS[spot][round]);
  return out.slice(0, max);
}
