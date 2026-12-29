"""Winkelfoto's met labels uit de tekst van de winkel zelf.

    python shop_data.py <datamap>            -> <datamap>/shop.npz en shop_jpg.bin

Winkels schrijven soort, kleur, patroon en stof gewoon in de naam ("Navy Striped Cotton Shirt"). Dat zijn gratis labels
voor precies het soort foto's dat de app nu het meest krijgt. Twee bronnen: Fashion Product Images (alle kleding, niet alleen
de 260 per soort van prepare.py) en de losse stukken van Polyvore.
"""
import glob, io, json, re, sys, zlib
from collections import Counter
from multiprocessing import Pool

import numpy as np
import pyarrow.parquet as pq
from PIL import Image

import labels as L

SIZE = 208

# Volgorde telt: het eerste woord dat past wint. 'Effen' alleen als de winkel het echt zegt.
PATTERN = [
    ("animal", r"leopard|zebra|snake ?skin|python print|animal print|cheetah|tiger print|cow print|leo print"),
    ("dotted", r"polka|\bdot(s|ted|ty)?\b"),
    ("checked", r"\bcheck(s|ed|ered)?\b|plaid|tartan|gingham|houndstooth|buffalo check|windowpane"),
    ("striped", r"\bstrip(e|es|ed|y|ey)\b|pinstripe|breton"),
    ("floral", r"floral|flower|\brose print|botanical|hibiscus|paisley floral"),
    ("graphic", r"graphic|\blogo\b|slogan|\bprinted?\b.*\b(t-?shirt|tee|sweatshirt|hoodie)|\b(t-?shirt|tee|sweatshirt|hoodie).*\bprint"),
    ("other", r"paisley|geometric|abstract|camo(uflage)?|tie.?dye|jacquard|aztec|tribal|lace\b|sequin|embroider|colou?r.?block|patchwork|ombr[eé]|fair ?isle"),
    ("solid", r"\bsolid\b|\bplain\b|\bbasic\b"),
]
MATERIAL = [
    ("leer", r"(?<!faux )(?<!faux-)(?<!vegan )\bleather\b|\bsuede\b|lambskin|sheepskin|\bnubuck\b"),
    ("denim", r"\bdenim\b|\bjeans?\b|chambray"),
    ("wol", r"\bwool|cashmere|merino|mohair|\bangora\b|tweed"),
    ("linnen", r"\blinen\b"),
    ("viscose", r"viscose|\brayon\b|\bmodal\b|\bcrepe\b|\bcrêpe\b"),
    ("synthetisch", r"polyester|nylon|\bshell jacket|\bfaux|\bpu\b|puffer|quilted|chiffon|\bfleece\b|gore-?tex|spandex|neoprene"),
    ("acryl", r"acrylic"),
    ("katoen", r"\bcotton|\bpoplin|\boxford shirt|\bjersey\b|\bpique|\btwill\b|\bcorduroy|\bflannel"),
]
COLOR = [
    ("beige", r"beige|\bcamel\b|\bnude\b|\bcream\b|\bsand\b|\bkhaki\b|\btaupe\b|\bstone\b|\becru\b|\boatmeal\b"),
    ("blauw", r"\bblue\b|\bnavy\b|\bcobalt\b|\bindigo\b|\broyal blue"), ("zwart", r"\bblack\b|\bnoir\b"),
    ("wit", r"\bwhite\b|\bivory\b"), ("grijs", r"\bgr[ea]y\b|\bcharcoal\b|\bheather gr"), ("roze", r"\bpink\b|\bblush\b|\bfuchsia\b"),
    ("groen", r"\bgreen\b|\bolive\b|\bemerald\b|\bmint\b"), ("rood", r"\bred\b|\bburgundy\b|\bmaroon\b|\bcrimson\b|\bwine\b"),
    ("bruin", r"\bbrown\b|\bcognac\b|\bchocolate\b|\btan\b"), ("paars", r"\bpurple\b|\blilac\b|\blavender\b|\bplum\b"),
    ("geel", r"\byellow\b|\bmustard\b"), ("oranje", r"\borange\b|\bcoral\b|\brust\b"), ("turquoise", r"turquoise|\bteal\b|\baqua\b"),
]
WEAR = {"top", "outerwear", "bottom", "dress"}  # alleen bij kleding zegt patroon en stof iets


def first(rules, text):
    return next((name for name, r in rules if re.search(r, text)), None)


def all_of(rules, text):
    return [name for name, r in rules if re.search(r, text)]


def bucket(key):
    return zlib.crc32(key.encode()) % 10000 / 10000


def small(b):
    """Vierkant van 208 op een egale rand, als kleine jpg."""
    im = Image.open(io.BytesIO(b)).convert("RGB")
    f = SIZE / max(im.size)
    im = im.resize((max(1, round(im.width * f)), max(1, round(im.height * f))), Image.BILINEAR)
    a = np.asarray(im)
    edge = tuple(int(v) for v in np.median(np.concatenate([a[0], a[-1], a[:, 0], a[:, -1]]), 0))
    out = Image.new("RGB", (SIZE, SIZE), edge)
    out.paste(im, ((SIZE - im.width) // 2, (SIZE - im.height) // 2))
    s = io.BytesIO(); out.save(s, "JPEG", quality=90)
    return s.getvalue()


def label(types, text, color=None):
    t = text.lower()
    wear = L.CATEGORY_OF[types[0]] in WEAR
    pat = first(PATTERN, t) if wear else None
    mat = "denim" if types == ["jeans"] else first(MATERIAL, t) if wear else None
    if mat == "denim" and types[0] in ("tshirt", "trui", "top"):  # "gaat goed bij je jeans"
        mat = None
    cols = [color] if color else all_of(COLOR, t)
    return types, cols if 0 < len(cols) <= 2 else [], pat, mat


def product(path):
    out, pf = [], pq.ParquetFile(path)
    for g in range(pf.num_row_groups):
        for r in pf.read_row_group(g, columns=["image", "id", "articleType", "baseColour", "productDisplayName", "gender"]).to_pylist():
            types = L.PRODUCT.get(r["articleType"])
            if not types:
                continue
            b = bucket(f"p{r['id']}")  # zelfde verdeling als prepare.py
            out.append((small(r["image"]["bytes"]), *label(types, r["productDisplayName"] or "", L.PRODUCT_COLOR.get(r["baseColour"])),
                        2 if b < .10 else 1 if b < .15 else 0, 0, r["gender"] == "Men"))
    return out


def polyvore(args):
    path, split = args
    out, pf = [], pq.ParquetFile(path)
    for g in range(pf.num_row_groups):
        for r in pf.read_row_group(g, columns=["image", "category", "text", "item_ID"]).to_pylist():
            types = next((t for p, t in L.POLYVORE if re.search(p, r["category"].lower())), None)
            sp = split.get(r["item_ID"])
            if not types or sp is None:
                continue
            rec = label(types, r["text"] or "")
            if not (rec[2] or rec[3] or rec[1]):
                continue
            out.append((small(r["image"]["bytes"]), *rec, sp, 1, r["category"].startswith("Men's")))
    return out


def run(job):
    return job[0](job[1])


if __name__ == "__main__":
    root = sys.argv[1]
    d = json.load(open(f"{root}/pv.json"))
    split = {}
    for k, sets in d["outfits"].items():
        for s in sets:
            for i in s["items"]:
                if i >= 0:
                    split[d["ids"][i]] = max(split.get(d["ids"][i], 0), {"train": 0, "valid": 1, "test": 2}.get(k, 1))
    jobs = [(product, p) for p in sorted(glob.glob(f"{root}/fpi2/*.parquet"))]
    jobs += [(polyvore, (p, split)) for p in sorted(glob.glob(f"{root}/pv/*.parquet"))]
    at, off, rows = 0, [0], []
    with open(f"{root}/shop_jpg.bin", "wb") as f, Pool(4) as pool:
        for part in pool.imap(run, jobs):
            for b, types, cols, pat, mat, sp, src, men in part:
                f.write(b); at += len(b); off.append(at)
                a, c = np.zeros(len(L.TYPES), bool), np.full(len(L.COLORS), -1, np.int8)
                a[[L.TYPES.index(t) for t in types]] = True
                if cols:
                    c[:] = 0; c[[L.COLORS.index(x) for x in cols]] = 1
                rows.append((a, c, L.PATTERNS.index(pat) if pat else -1, L.MATERIALS.index(mat) if mat else -1, sp, src, men))
            print(len(rows), flush=True)
    a, c, p, m, sp, src, men = map(np.array, zip(*rows))
    np.savez(f"{root}/shop.npz", allowed=a, color=c, pattern=p, material=m, split=sp, source=src, men=men, offset=np.array(off))
    for s, n in enumerate(["producten", "polyvore"]):
        print(n, [int(((src == s) & (sp == k)).sum()) for k in range(3)])
        k = src == s
        print("  patroon", Counter(L.PATTERNS[i] for i in p[k & (p >= 0)]), "\n  stof", Counter(L.MATERIALS[i] for i in m[k & (m >= 0)]))
