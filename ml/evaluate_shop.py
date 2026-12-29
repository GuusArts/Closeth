"""Meet een herkenner op winkelfoto's die niet in de training zitten (labels uit de tekst van de winkel).

    python evaluate_shop.py <datamap> <map met model.pt> [nog een map ...] [--val]
"""
import json, sys

import numpy as np
import torch

import labels as L
from train import CAT_IDX, CATS, ClothingNet, split_out
from shop_train import Shop, shop_plain


@torch.no_grad()
def predict(model, shop, idx, bs=128):
    model.eval()
    return torch.cat([model(shop_plain(shop.images(idx[i:i + bs])).to(memory_format=torch.channels_last)) for i in range(0, len(idx), bs)])


def balanced(pred, y, n):
    """Elke soort telt even zwaar: anders wint een netwerk dat altijd 'katoen' zegt."""
    return float(np.mean([(pred[y == k] == k).mean() for k in range(n) if (y == k).sum() >= 15]))


def report(z, m, idx):
    t, c, p, mat = split_out(z)
    al = torch.from_numpy(m["allowed"][idx]).float()
    r = torch.arange(len(idx))
    hit = al[r, t.argmax(1)].numpy() > 0
    cat = torch.zeros(len(t), len(CATS)).index_add_(1, CAT_IDX, t.softmax(1)).argmax(1)
    cok = (torch.zeros(len(t), len(CATS)).index_add_(1, CAT_IDX, al)[r, cat] > 0).numpy()
    src, men = m["source"][idx], m["men"][idx]
    first = m["allowed"][idx].argmax(1)
    wear = np.isin(first, [i for i, x in enumerate(L.TYPES) if L.CATEGORY_OF[x] in ("top", "outerwear", "bottom", "dress")])
    out = {}
    for name, k in (("producten", src == 0), ("producten, herenkleding", (src == 0) & men & wear), ("polyvore", src == 1)):
        if k.any():
            out[name] = {"n": int(k.sum()), "type": round(float(hit[k].mean()), 4), "categorie": round(float(cok[k].mean()), 4)}
    col = m["color"][idx]; k = col[:, 0] >= 0
    good = col[np.arange(len(idx)), c.argmax(1).numpy()] == 1
    out["kleur"] = {"n": int(k.sum()), "goed": round(float(good[k].mean()), 4)}
    for name, zz, names in (("pattern", p, L.PATTERNS), ("material", mat, L.MATERIALS)):
        y = m[name][idx]; k = y >= 0
        q = zz.argmax(1).numpy()
        out[name] = {"n": int(k.sum()), "goed": round(float((q[k] == y[k]).mean()), 4), "per soort": round(balanced(q[k], y[k], len(names)), 4),
                     **{names[i]: round(float((q[y == i] == i).mean()), 3) for i in range(len(names)) if (y == i).sum() >= 15}}
    return out, hit, first


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    torch.set_num_threads(4)
    shop = Shop(args[0])
    idx = np.where(shop.meta["split"] == (1 if "--val" in sys.argv else 2))[0]
    rng = np.random.default_rng(0)
    if len(idx) > 6000:
        idx = np.sort(rng.choice(idx, 6000, replace=False))
    for run in args[1:]:
        model = ClothingNet(False); model.load_state_dict(torch.load(f"{run}/model.pt", map_location="cpu")); model.to(memory_format=torch.channels_last)
        res, hit, first = report(predict(model, shop, idx), shop.meta, idx)
        print(run)
        for k, v in res.items():
            print("  ", k, json.dumps(v, ensure_ascii=False))
        print("   per type:", ", ".join(f"{L.TYPES[i]} {hit[first == i].mean():.0%} ({(first == i).sum()})" for i in range(len(L.TYPES)) if (first == i).sum() >= 15))
