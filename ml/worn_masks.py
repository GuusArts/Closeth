"""Laat een groot model aanwijzen welk kledingstuk iemand draagt, zonder de persoon zelf.

    python worn_masks.py <map met parquet van fashion-product-images> <uitvoermap> [aantal]

Webwinkels tonen kleding vaak gedragen door een model. Ons uitknipmodel zag alleen losse
stukken en knipte de persoon dus mee uit. SegFormer B2 (mattmdjaga/segformer_b2_clothes, MIT)
kent het verschil tussen stof, huid en haar; van zijn maskers leert distill.py het ook.

Uitvoer als bij teacher_masks.py. Testfoto's komen uit een ander bestand dan de oefenfoto's.
Kan onderbroken en hervat worden.
"""
import io, pathlib, random, sys

import numpy as np
import pyarrow.parquet as pq
import torch
import torch.nn.functional as F
from PIL import Image
from scipy import ndimage
from transformers import SegformerForSemanticSegmentation

from teacher_masks import MEAN, SIDE, STD, save

# Klassen van het grote model: 2 haar, 4 bovenkleding, 5 rok, 6 broek, 7 jurk, 11 gezicht, 12-15 benen en armen.
UPPER, SKIRT, PANTS, DRESS, BODY = [4, 7], [5, 7], [6], [4, 5, 7], [2, 11, 12, 13, 14, 15]
WANT = {"Tshirts": UPPER, "Shirts": UPPER, "Tops": UPPER, "Sweaters": UPPER, "Sweatshirts": UPPER, "Jackets": UPPER, "Blazers": UPPER,
        "Tunics": UPPER, "Rain Jacket": UPPER, "Jeans": PANTS, "Trousers": PANTS, "Track Pants": PANTS, "Shorts": PANTS, "Leggings": PANTS,
        "Skirts": SKIRT, "Dresses": DRESS}
MOST = {"Tshirts": .2, "Shirts": .16}  # die komen veel vaker voor dan de rest


def rows(folder, test):
    files = sorted(pathlib.Path(folder).glob("*.parquet")); out = {}
    for f in files[-1:] if test else files[:-1]:
        t = pq.ParquetFile(f)
        for g in range(t.num_row_groups):
            for r in t.read_row_group(g, columns=["id", "articleType"]).to_pylist():
                if r["articleType"] in WANT: out.setdefault(r["articleType"], []).append((f, g, r["id"]))
    return out


if __name__ == "__main__":
    src, dst, count = sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 900
    torch.set_num_threads(3); random.seed(5)
    net = SegformerForSemanticSegmentation.from_pretrained("mattmdjaga/segformer_b2_clothes").eval()
    for part, n in (("test", 60), ("train", count)):
        pathlib.Path(dst, part).mkdir(parents=True, exist_ok=True)
        pool = rows(src, part == "test")
        chosen = {r for k, v in pool.items() for r in random.sample(v, min(len(v), round(n * 1.9 * MOST.get(k, .064))))}
        kept = seen = 0
        for f, g in sorted({(f, g) for f, g, _ in chosen}):
            for r in pq.ParquetFile(f).read_row_group(g).to_pylist():
                if (f, g, r["id"]) not in chosen: continue
                seen += 1; out = f"{dst}/{part}/{r['id']}"
                if pathlib.Path(out + ".jpg").exists(): kept += 1; continue
                im = Image.open(io.BytesIO(r["image"]["bytes"])).convert("RGB")
                k = SIDE / max(im.size); small = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
                x = torch.from_numpy(((np.asarray(im.resize((512, 512)), np.float32) / 255 - MEAN) / STD).transpose(2, 0, 1)[None])
                with torch.no_grad(): p = F.interpolate(net(x).logits, size=(512, 512), mode="bilinear").softmax(1)[0].numpy()
                if p[BODY].sum(0).mean() < .012: continue  # geen mens in beeld: daar gaat het al goed
                z = p[WANT[r["articleType"]]].sum(0); on = z > .5
                label, m = ndimage.label(on)
                if not m: continue
                size = ndimage.sum(on, label, range(1, m + 1)); big = np.isin(label, 1 + np.where(size > size.max() * .12)[0])
                full = ndimage.binary_fill_holes(big); holes = full & ~big; hl, hm = ndimage.label(holes)
                for h in range(1, hm + 1):  # kleine gaten dicht; een opening bij een arm blijft open
                    if (hl == h).sum() < size.max() * .01: big |= hl == h
                z = np.where(big, np.maximum(z, .55), np.minimum(z, .45)); share, doubt = big.mean(), ((z > .1) & (z < .9)).mean()
                if not (.05 < share < .8 and doubt < .03 + .08 * share): continue
                save(out, small, Image.fromarray((z * 255).astype(np.uint8))); kept += 1
                if kept % 50 == 0: print(part, seen, "bekeken,", kept, "bruikbaar", flush=True)
        print(part, "klaar:", kept, "van", seen, flush=True)
