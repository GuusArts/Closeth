"""Zet de drie datasets om naar één set van vierkante beelden met masker en labels.

    python prepare.py <datamap> <pad naar clothing-dataset>

<datamap> bevat sh/*.parquet (secondhand), fpi2/*.parquet (productfoto's) en
imagenette2-160/ (voorbeelden van 'geen kleding').
"""
import csv, glob, io, json, random, sys, zlib
from collections import Counter, defaultdict
from multiprocessing import Pool

import numpy as np
import pyarrow.parquet as pq
from PIL import Image
from scipy import ndimage

import labels as L

SIZE = 208
DATA, CLOTHING_DIR = sys.argv[1], sys.argv[2]
T = {t: i for i, t in enumerate(L.TYPES)}


def bucket(key: str) -> float:
    return zlib.crc32(key.encode()) % 10000 / 10000


def split_of(key: str, val=0.05, test=0.10) -> int:
    b = bucket(key)
    return 2 if b < test else 1 if b < test + val else 0


def background(a: np.ndarray, white: bool) -> np.ndarray:
    """Masker van de achtergrond: (bijna) zwarte of witte vlakken die echt groot zijn of de rand raken."""
    bg = a.min(2) >= 244 if white else a.max(2) <= 3
    lab, n = ndimage.label(bg)
    if not n:
        return bg
    edge = np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))
    keep = np.zeros(n + 1, bool)
    keep[edge] = True
    keep[0] = False
    return keep[lab]


def square(im: Image.Image, mode: str):
    im = im.convert("RGB")
    im.thumbnail((SIZE, SIZE), Image.BILINEAR) if max(im.size) > SIZE else None
    if max(im.size) < SIZE:
        f = SIZE / max(im.size)
        im = im.resize((max(1, round(im.width * f)), max(1, round(im.height * f))), Image.BILINEAR)
    a = np.asarray(im)
    mask = np.full(a.shape[:2], 255, np.uint8)
    if mode in ("black", "white"):
        mask[background(a, mode == "white")] = 0
    out, m = np.zeros((SIZE, SIZE, 3), np.uint8), np.zeros((SIZE, SIZE), np.uint8)
    y, x = (SIZE - a.shape[0]) // 2, (SIZE - a.shape[1]) // 2
    out[:] = a.reshape(-1, 3).mean(0).astype(np.uint8)
    out[y:y + a.shape[0], x:x + a.shape[1]] = a
    m[y:y + a.shape[0], x:x + a.shape[1]] = mask
    return out, m


def record(types, colors=None, pattern=-1, material=-1, source=0, split=0):
    allowed = np.zeros(len(L.TYPES), bool)
    allowed[[T[t] for t in types]] = True
    c = np.full(len(L.COLORS), -1, np.int8)
    if colors:
        c[:] = 0
        c[[L.COLORS.index(x) for x in colors]] = 1
    return allowed, c, pattern, material, source, split


def secondhand(path):
    pf = pq.ParquetFile(path)
    names = json.loads(pf.schema_arrow.metadata[b"huggingface"])["info"]["features"]
    val = lambda r, k: names[k]["names"][r[k]] if r[k] is not None and r[k] >= 0 else ""
    out = []
    for g in range(pf.num_row_groups):
        for r in pf.read_row_group(g, columns=["image", "filename", "image_type", "type", "pattern", "material", "colors"]).to_pylist():
            types = L.SECONDHAND.get(val(r, "type").strip().lower())
            if not types:
                continue
            colors = [L.SECONDHAND_COLOR[c] for c in L.SECONDHAND_COLOR if f"'{c}'" in (r["colors"] or "")]
            pattern = -1
            if r["image_type"] == "front":  # een print zit vaak niet op de rug
                p = L.SECONDHAND_PATTERN.get(val(r, "pattern"))
                pattern = L.PATTERNS.index(p) if p else -1
            mat = "denim" if types == ["jeans"] else L.material_of(r["material"])
            # Voor- en achterkant van hetzelfde stuk zijn dezelfde dag gemaakt: splitsen per dag.
            day = "_".join(r["filename"].split("_")[1:4])
            out.append((*square(Image.open(io.BytesIO(r["image"]["bytes"])), "black"),
                        record(types, colors, pattern, L.MATERIALS.index(mat) if mat else -1, 0, split_of("sh" + day))))
    return out


def product(path):
    pf = pq.ParquetFile(path)
    seen, out = Counter(), []
    for g in range(pf.num_row_groups):
        for r in pf.read_row_group(g, columns=["image", "id", "articleType", "baseColour"]).to_pylist():
            types = L.PRODUCT.get(r["articleType"])
            if not types or seen[types[0]] >= 260:
                continue
            seen[types[0]] += 1
            c = L.PRODUCT_COLOR.get(r["baseColour"])
            out.append((*square(Image.open(io.BytesIO(r["image"]["bytes"])), "white"),
                        record(types, [c] if c else None, -1, -1, 1, split_of(f"p{r['id']}"))))
    return out


def phone(rows):
    out = []
    for r, split in rows:
        try:
            im = Image.open(f"{CLOTHING_DIR}/images/{r['image']}.jpg")
            out.append((*square(im, "photo"), record(L.CLOTHING[r["label"]], None, -1, -1, 2, split)))
        except OSError:
            pass
    return out


def negatives(args):
    files, split = args
    return [(*square(Image.open(f), "photo"), record(["geen_kleding"], None, -1, -1, 3, split)) for f in files]


def run(job):
    fn, arg = job
    return fn(arg)


if __name__ == "__main__":
    random.seed(0)
    rows = [r for r in csv.DictReader(open(f"{CLOTHING_DIR}/images.csv")) if r["label"] in L.CLOTHING]
    # Splits per inzender: het model ziet nooit testfoto's van iemand uit de training.
    rows = [(r, split_of("s" + r["sender_id"], val=0.12, test=0.30)) for r in rows]
    neg_train = random.sample(sorted(glob.glob(f"{DATA}/imagenette2-160/train/*/*.JPEG")), 3000)
    neg_test = random.sample(sorted(glob.glob(f"{DATA}/imagenette2-160/val/*/*.JPEG")), 800)
    jobs = [(secondhand, p) for p in sorted(glob.glob(f"{DATA}/sh/*.parquet"))]
    jobs += [(product, p) for p in sorted(glob.glob(f"{DATA}/fpi2/*.parquet"))]
    jobs += [(phone, rows[i::4]) for i in range(4)]
    jobs += [(negatives, (neg_train, 0)), (negatives, (neg_test[:300], 1)), (negatives, (neg_test[300:], 2))]

    meta, n = [], 0
    with open(f"{DATA}/img.bin", "wb") as fi, open(f"{DATA}/mask.bin", "wb") as fm, Pool(4) as pool:
        for part in pool.imap_unordered(run, jobs):
            for im, m, rec in part:
                fi.write(im.tobytes()); fm.write(m.tobytes()); meta.append(rec)
            print(len(meta), flush=True)
    a, c, p, m, src, sp = map(np.array, zip(*meta))
    np.savez(f"{DATA}/meta.npz", allowed=a, color=c, pattern=p, material=m, source=src, split=sp)
    for s, name in enumerate(["secondhand", "product", "telefoon", "negatief"]):
        print(name, [int(((src == s) & (sp == k)).sum()) for k in range(3)])
    print("materiaal", Counter(m.tolist()), "patroon", Counter(p.tolist()))
