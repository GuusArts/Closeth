"""Maakt oefenbeelden waarop per beeldpunt staat welk soort kleding daar zit.

    python part_views.py <map met Fashionpedia> <uitvoermap> [aantal]
    python part_views.py <map met Fashionpedia> <uitvoermap> [aantal] klein

Op een foto van een schoen aan je voet staan ook je broek en je sok. Om die uit elkaar te houden
leert het uitknipnetwerk (distill.py) van Fashionpedia: 45.000 foto's van mensen, waarop elk
kledingstuk met de hand is omlijnd (annotaties CC BY 4.0, fashionpedia.github.io).

Nodig in de map: instances_attributes_{train,val}2020.json, train2020.zip en val_test2020.zip.
Van elke foto maken we een beeld: soms helemaal, vaker van dichtbij op een stuk, want zo
fotografeer je kleding om hem op te hangen. Uitvoer: <split>/<id>.jpg en .png (soort per punt).
Met "klein" komt er een map bij met alleen schoenen, sokken, tassen en hoeden van dichtbij. Daar staan er op gewone foto's
te weinig van, en te klein: zonder deze map hield het netwerk de hiel van een schoen voor een broekspijp.
"""
import io, json, pathlib, sys, zipfile
from multiprocessing import Pool

import numpy as np
from PIL import Image, ImageDraw

SIDE = 448
PARTS = ["niets", "boven", "jas", "jurk", "onder", "schoen", "sok", "tas", "hoofd", "overig"]
# Nummers van Fashionpedia; kragen, zakken en ritsen (27 en hoger) horen al bij het stuk zelf.
KIND = {0: 1, 1: 1, 2: 1, 3: 1, 5: 1, 4: 2, 9: 2, 12: 2, 10: 3, 11: 3, 6: 4, 7: 4, 8: 4, 23: 5, 20: 6, 21: 6, 22: 6, 24: 7, 14: 8, 15: 8,
        13: 9, 16: 9, 17: 9, 18: 9, 19: 9, 25: 9}
LIKE = np.array([0, 1, 1.2, 1, 1.2, 3, 2.5, 1.2, .6, .25])  # hoe graag we op een soort inzoomen


def paint(size, marks):
    """Grote stukken eerst, zodat een riem of tas er bovenop komt."""
    out = Image.new("L", size); d = ImageDraw.Draw(out)
    for m in sorted(marks, key=lambda m: -m["area"]):
        k = KIND[m["category_id"]]; s = m["segmentation"]
        if isinstance(s, dict):  # afwisselend lengtes van uit en aan, per kolom
            if not isinstance(s["counts"], list): continue
            v = np.repeat(np.arange(len(s["counts"])) % 2, s["counts"]).reshape(s["size"][1], s["size"][0]).T
            out.paste(k, mask=Image.fromarray((v * 255).astype(np.uint8))); d = ImageDraw.Draw(out)
        else:
            for p in s:
                if len(p) >= 6: d.polygon(p, fill=k)
    return out


def view(w, h, marks, r, small=False):
    """Welk deel van de foto we nemen: alles, of dichtbij een stuk."""
    if not small and (r.random() < .3 or not marks): return 0, 0, w, h
    p = np.array([LIKE[KIND[m["category_id"]]] * (not small or tiny(m) > 0) for m in marks]); m = marks[r.choice(len(marks), p=p / p.sum())]
    x, y, bw, bh = m["bbox"]; cx, cy, zoom = x + bw / 2, y + bh / 2, r.uniform(1.05, 2.6)
    if KIND[m["category_id"]] == 5 and r.random() < .5:  # beide schoenen
        for o in marks:
            if o is not m and o["category_id"] == 23:
                x0, y0 = min(x, o["bbox"][0]), min(y, o["bbox"][1]); x1, y1 = max(x + bw, o["bbox"][0] + o["bbox"][2]), max(y + bh, o["bbox"][1] + o["bbox"][3])
                bw, bh, cx, cy = x1 - x0, y1 - y0, (x0 + x1) / 2, (y0 + y1) / 2
    ratio = r.choice([9 / 16, 3 / 4, 3 / 4, 1, 4 / 3]); hh = max(bh, bw / ratio) * zoom; ww = hh * ratio
    cx += r.uniform(-.5, .5) * max(0, ww - bw); cy += r.uniform(-.5, .5) * max(0, hh - bh)
    x0, y0, x1, y1 = max(0, cx - ww / 2), max(0, cy - hh / 2), min(w, cx + ww / 2), min(h, cy + hh / 2)
    return (0, 0, w, h) if min(x1 - x0, y1 - y0) < 90 else (x0, y0, x1, y1)


def tiny(m):
    """Hoe groot dit stuk in beeld is, als het een schoen, sok, tas of hoed is."""
    k = KIND[m["category_id"]]; return (1.6 if k == 6 else 1) * max(m["bbox"][2:]) if k in (5, 6, 7, 8) and max(m["bbox"][2:]) > 60 else 0


def make(job):
    source, out, rows, seed, small = job; r = np.random.default_rng(seed); z = zipfile.ZipFile(source)
    names = {n.rsplit("/", 1)[-1]: n for n in z.namelist()}; n = 0
    for i, (name, marks) in rows:
        if name not in names: continue
        im = Image.open(io.BytesIO(z.read(names[name]))).convert("RGB"); label = paint(im.size, marks); box = view(*im.size, marks, r, small)
        k = SIDE / max(box[2] - box[0], box[3] - box[1]); size = max(1, round((box[2] - box[0]) * k)), max(1, round((box[3] - box[1]) * k))
        a = Image.new("RGB", (SIDE, SIDE), (124, 116, 104)); b = Image.new("L", (SIDE, SIDE)); at = (SIDE - size[0]) // 2, (SIDE - size[1]) // 2
        a.paste(im.resize(size, Image.BICUBIC, box=box), at); b.paste(label.resize(size, Image.NEAREST, box=box), at)
        b.save(f"{out}/{i}.png"); a.save(f"{out}/{i}.jpg", quality=90); n += 1
    return n


if __name__ == "__main__":
    src, dst, count = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]), int(sys.argv[3]) if len(sys.argv) > 3 else 8000
    todo = [("klein", "train", "train2020.zip", count), ("kleintest", "val", "val_test2020.zip", 200)] if "klein" in sys.argv else [("test", "val", "val_test2020.zip", 600), ("train", "train", "train2020.zip", count)]
    for part, file, pack, most in todo:
        small = part.startswith("klein")
        out = dst / part; out.mkdir(parents=True, exist_ok=True)
        d = json.load(open(src / f"instances_attributes_{file}2020.json")); marks = {}
        for a in d["annotations"]:
            if a["category_id"] in KIND: marks.setdefault(a["image_id"], []).append({k: a[k] for k in ("category_id", "area", "bbox", "segmentation")})
        rows = [(i["id"], (i["file_name"], marks[i["id"]])) for i in d["images"] if i["id"] in marks]; del d, marks
        np.random.default_rng(6).shuffle(rows)
        if small: rows = sorted((r for r in rows if any(tiny(m) for m in r[1][1])), key=lambda r: -max(tiny(m) for m in r[1][1]))
        rows = rows[:most]
        with Pool(4) as pool: print(part, sum(pool.map(make, [(src / pack, out, rows[k::4], k + 9 * small, small) for k in range(4)])), "beelden", flush=True)
