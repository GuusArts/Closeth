/**
 * Na `expo export -p web`: zet in index.html welke bestanden Start meteen nodig heeft. De browser haalt ze dan
 * tegelijk op, in plaats van pas nadat het vorige bestand gelezen is.
 *
 *   node scripts/voorladen.mjs [map]   (standaard dist)
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dist = process.argv[2] ?? "dist", page = join(dist, "index.html"), code = join(dist, "_expo/static/js/web");
const files = readdirSync(code), entry = readFileSync(join(code, files.find((f) => /^entry-.*\.js$/.test(f))), "utf8");

/** Het bestand van een scherm. In de code staat: "./(tabs)/index.tsx": ... d[3], en bij die module 3 → 763 → het bestand. */
function chunk(route) {
  const at = entry.indexOf(`"./${route}"`), slot = at >= 0 && /d\[(\d+)\],d\.paths/.exec(entry.slice(at, at + 200))?.[1];
  const tail = entry.slice(at), list = /\},\d+,\{([^{}]*?),?"paths":(\{[^{}]*\})/.exec(tail);
  const id = list && new RegExp(`(?:^|,)"?${slot}"?:(\\d+)`).exec(list[1])?.[1];
  const file = id && JSON.parse(list[2])[id];
  if (!file) throw new Error(`Geen los bestand gevonden voor ${route}: is de opbouw van de export veranderd?`);
  return file;
}

/** Een letter, waar die ook in assets staat. */
function font(name) {
  const file = readdirSync(join(dist, "assets"), { recursive: true }).find((f) => String(f).split("/").pop().startsWith(`${name}.`));
  if (!file) throw new Error(`Letter ${name} niet gevonden`);
  return `/assets/${file}`;
}

const scripts = ["_layout.tsx", "(tabs)/_layout.tsx", "(tabs)/index.tsx"].map(chunk);
const fonts = ["400Regular", "500Medium", "600SemiBold"].map((w) => font(`HankenGrotesk_${w}`));
const api = files.filter((f) => f.endsWith(".js")).map((f) => /https:\/\/[a-z0-9]+\.supabase\.co/.exec(readFileSync(join(code, f), "utf8"))?.[0]).find(Boolean);

const links = [
  api && `<link rel="preconnect" href="${api}" crossorigin />`,
  ...scripts.map((href) => `<link rel="preload" as="script" href="${href}" />`),
  ...fonts.map((href) => `<link rel="preload" as="font" type="font/ttf" href="${href}" crossorigin />`),
].filter(Boolean);

const html = readFileSync(page, "utf8").replace(/\n?\s*<!-- vooruit -->[\s\S]*?<!-- \/vooruit -->/, "");
writeFileSync(page, html.replace("</head>", `\n  <!-- vooruit -->\n  ${links.join("\n  ")}\n  <!-- /vooruit --></head>`));
console.log(`Start haalt ${links.length} dingen vooruit op`);
