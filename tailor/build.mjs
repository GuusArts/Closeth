// Bouwt de 3D-pagina tot een bestand dat de app meeneemt: node build.mjs <uitvoer.ts>
import { build } from "esbuild";
import { writeFileSync } from "node:fs";
const r = await build({
  entryPoints: ["src/page.js"],
  bundle: true,
  minify: true,
  format: "iife",
  target: ["es2020", "safari15"],
  write: false,
  charset: "utf8",
  legalComments: "none",
});
const js = r.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
const html = `<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"><style>html,body{margin:0;height:100%;overflow:hidden;background:transparent;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent;overscroll-behavior:none}#stage{position:fixed;inset:0;touch-action:none;-webkit-mask:linear-gradient(transparent,#000 24px);mask:linear-gradient(transparent,#000 24px)}canvas{display:block}</style></head><body><div id="stage"></div><script>${js}</script></body></html>`;
writeFileSync(
  process.argv[2],
  `// Gemaakt door tailor/build.mjs, niet met de hand aanpassen. Bevat three.js (MIT, https://threejs.org).\nexport const TAILOR_PAGE: string = ${JSON.stringify(html)};\n`,
);
console.log(Math.round(html.length / 1024), "KB");
