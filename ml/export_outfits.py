"""Schrijft het pasmodel naar supabase/functions/_shared/fit/weights.ts en ijkt de score.

    python export_outfits.py <map met model.pt en outfit.pt> <datamap> <versie>

De score in de app is een percentage: beter dan zoveel procent van willekeurige
combinaties. Die willekeurige combinaties maken we van telefoonfoto's, want dat zijn
ook de foto's die de app krijgt (accessoires komen van productfoto's).
"""
import base64, json, pathlib, sys

import numpy as np
import torch
import torch.nn.functional as F

import labels as L
import train as T
from outfit_data import CATS
from train_outfits import ASPECTS, PAIR, OutfitNet, pad

OUT = pathlib.Path(__file__).parent.parent / "supabase/functions/_shared/fit/weights.ts"
LOOKS = [("top", "bottom"), ("top", "bottom", "shoes"), ("dress", "shoes"), ("top", "bottom", "shoes", "outerwear"),
         ("top", "bottom", "shoes", "accessory"), ("dress", "shoes", "outerwear"), ("dress", "shoes", "accessory"),
         ("top", "bottom", "shoes", "outerwear", "accessory"), ("top", "bottom", "outerwear"), ("dress", "outerwear"),
         ("top", "bottom", "shoes", "outerwear", "accessory", "accessory")]


@torch.no_grad()
def phone_features(model, data):
    src, allowed = data.meta["source"], data.meta["allowed"]
    use = np.where((src == 2) | ((src == 1) & (data.meta["split"] > 0)))[0]
    first = allowed[use].argmax(1)
    names = np.array([L.CATEGORY_OF[t] for t in L.TYPES])[first]
    keep = np.array([(s == 2) or (n == "accessory") for s, n in zip(src[use], names)]) & (names != "none")
    use, names = use[keep], names[keep]
    out = [[], [], []]
    model.eval()
    for i in range(0, len(use), 128):
        x, m, y = data.load(use[i:i + 128])
        f = model.embed(T.plain(x, m, y["source"]))
        _, c, p, _ = T.split_out(model.out(f))
        for o, v in zip(out, (c.sigmoid(), p.softmax(1), F.normalize(f, dim=1) * 8)):
            o.append(v)
    return [torch.cat(o) for o in out], np.array([CATS.index(n) for n in names])


if __name__ == "__main__":
    run, root, version = sys.argv[1], sys.argv[2], int(sys.argv[3])
    torch.set_num_threads(4)
    net = OutfitNet([len(L.COLORS), len(L.PATTERNS), 512]); net.load_state_dict(torch.load(f"{run}/outfit.pt")); net.eval()
    cnn = T.ClothingNet(False); cnn.load_state_dict(torch.load(f"{run}/model.pt"))
    feats, cat = phone_features(cnn, T.Data(root))
    rng = np.random.default_rng(0)
    tables = {}
    for n in range(2, 7):
        looks = [l for l in LOOKS if len(l) == n]
        sets = [[int(rng.choice(np.where(cat == CATS.index(c))[0])) for c in looks[rng.integers(len(looks))]] for _ in range(6000)]
        idx, mask = pad(sets)
        with torch.no_grad():
            s = net([f[idx] for f in feats], torch.from_numpy(cat)[idx], mask)
        s = torch.cat([s, s.sum(1, keepdim=True)], 1).numpy()
        tables[n] = [np.quantile(s[:, k], np.linspace(0, 1, 101)).round(4).tolist() for k in range(4)]
        print(n, "stukken: mediaan", s[:, 3].mean().round(3), "spreiding", s[:, 3].std().round(3))

    floats, at, parts = [], 0, []
    def put(t):
        global at
        v = t.detach().numpy().astype(np.float32).ravel(); floats.append(v); at += v.size
        return at - v.size
    for name, a in zip(ASPECTS, net.parts):
        parts.append({"name": name, "dim": a.proj.in_features, "proj": a.proj.out_features, "hidden": a.h.out_features,
                      "pw": put(a.proj.weight), "pb": put(a.proj.bias), "cat": put(a.cat.weight), "pair": put(a.pair.weight),
                      "hw": put(a.h.weight), "hb": put(a.h.bias), "ow": put(a.o.weight), "ob": put(a.o.bias)})
    spec = {"version": version, "pairs": PAIR.tolist(), "parts": parts, "tables": tables}
    OUT.write_text("// Gegenereerd door ml/export_outfits.py. Niet met de hand aanpassen.\n"
                   f"export const SPEC = {json.dumps(json.dumps(spec))};\n"
                   f"export const FLOATS = \"{base64.b64encode(np.concatenate(floats).tobytes()).decode()}\";\n")
    print(OUT, f"{OUT.stat().st_size / 1e6:.2f} MB")
