// De pagina die in de app draait (in een WebView, of in een iframe op het web). De app geeft stukken door, de pagina
// maakt er 3D van en meldt terug wat er gebeurt. Foto's blijven op het toestel.
import W from "./net.json";
import { picture, Stage } from "./stage.js";
import { useNet } from "./tailor.js";

const say = (m) => {
  const s = JSON.stringify({ closeth: true, ...m });
  if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(s);
  else if (window.parent !== window) window.parent.postMessage(s, "*");
};
window.addEventListener("error", (e) => say({ type: "fail", text: String(e.message) }));
let stage,
  turn = 0;
const seen = new Map();
const image = (p) => {
  if (!seen.has(p.key))
    seen.set(
      p.key,
      picture(p.url).catch((e) => {
        seen.delete(p.key);
        throw e;
      }),
    );
  return seen.get(p.key);
};

/** o: { pieces: [{ id, key, url, meta }], open, inline, mate } */
window.closethWear = async (o) => {
  const mine = ++turn;
  try {
    if (!o.pieces.length) {
      stage.clear();
      return say({ type: "done", pieces: [] });
    }
    say({ type: "busy", step: "photo" });
    const got = await Promise.all(
      o.pieces.map((p) =>
        image(p).then(
          (im) => ({ id: p.key, item: p.id, im, meta: p.meta }),
          () => null,
        ),
      ),
    );
    if (mine !== turn) return;
    const list = got.filter(Boolean);
    if (!list.length) throw new Error("geen beeld");
    stage.o.open = !!o.open;
    stage.o.flat = !!o.inline;
    stage.o.mate = !!o.mate;
    document.getElementById("stage").style.touchAction = o.inline ? "pan-y" : "none";
    const r = await stage.wear(list, (step, key) => say({ type: "busy", step, id: list.find((p) => p.id === key)?.item }));
    if (r && mine === turn) say({ type: "done", pieces: r.map((x) => ({ id: list.find((p) => p.id === x.id)?.item, sewn: x.sewn })) });
  } catch (e) {
    if (mine === turn) say({ type: "fail", text: String(e?.message ?? e) });
  }
};
window.closethTurn = (yaw) => {
  stage.turnTo(yaw);
};
/** Wat het maatje ervan vindt: het cijfer van het pasmodel (of null), en of de outfit een favoriet is. */
let loved = false;
window.closethMood = (score, love) => {
  stage.judge(score);
  if (love && !loved) stage.cheer();
  loved = !!love;
};

try {
  useNet(W);
  const el = document.getElementById("stage");
  stage = new Stage(el, { pad: 1.1, onTap: (key) => say({ type: "tap", key }) });
  window.addEventListener("resize", () => stage.resize());
  // Een iPhone pakt het tekengeheugen soms af als je even in een andere app zat; de app zet dan een nieuwe pagina neer.
  el.querySelector("canvas").addEventListener("webglcontextlost", () => say({ type: "lost" }));
  say({ type: "ready" });
} catch (e) {
  say({ type: "fail", text: String(e?.message ?? e) });
}
