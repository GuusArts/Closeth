"""De vormenbibliotheek: hoe nette kleding eruitziet als hij recht hangt.

    python shapes.py <datamap> <puntennetwerk.pt> [delen]

Leest productfoto's op een witte achtergrond (<datamap>/pv/*.parquet, Marqo/polyvore). Het puntennetwerk van de
kleermaker (tailor/) wijst hals, boorden, zoom en pijpen aan; daarmee krijgt elke omtrek dezelfde vaste volgorde. Links
en rechts worden gemiddeld, en gelijkende omtrekken gaan samen tot een voorbeeldvorm. Alleen die gemiddelden komen in de
app: elk van minstens drie stukken, zonder foto en zonder herkenbaar product.

_shared/cnn/straighten.ts gebruikt de vormen om een scheef gefotografeerd stuk recht te hangen.
"""
import base64, glob, json, os, pathlib, sys
from multiprocessing import Pool

import cv2
import numpy as np
import pyarrow.parquet as pq
import torch

sys.path.insert(0, str(pathlib.Path(__file__).parent / "tailor")); os.environ.setdefault("CLOSETH_DATA", ".")  # alleen nodig voor de toets van de kleermaker
from evalreal import prep, tens  # noqa: E402
from garments import AT, NAMES  # noqa: E402
from net import Net, decode  # noqa: E402

OUT = pathlib.Path(__file__).parent.parent / "supabase/functions/_shared/cnn/shapes.ts"
SCALE, MOST = 72, 64  # stapjes per eenheid in de 8-bits opslag, en hoogstens zoveel vormen per soort

# De omtrek als vaste stukjes: van, naar, aantal punten. t = met mouwen, v = zonder, b = broek, s = rok of jurk.
SEGMENTS = {
    "t": [("nL", "sL", 4), ("sL", "coL", 10), ("coL", "ciL", 4), ("ciL", "gL", 8), ("gL", "hL", 10), ("hL", "hR", 12),
          ("hR", "gR", 10), ("gR", "ciR", 8), ("ciR", "coR", 4), ("coR", "sR", 10), ("sR", "nR", 4), ("nR", "nL", 16)],
    "v": [("nL", "sL", 5), ("sL", "aL", 7), ("aL", "hL", 12), ("hL", "hR", 12), ("hR", "aR", 12), ("aR", "sR", 7), ("sR", "nR", 5), ("nR", "nL", 16)],
    "b": [("wL", "hoL", 18), ("hoL", "hiL", 4), ("hiL", "gM", 14), ("gM", "hiR", 14), ("hiR", "hoR", 4), ("hoR", "wR", 18), ("wR", "wL", 10)],
    "s": [("wL", "hL", 18), ("hL", "hR", 14), ("hR", "wR", 18), ("wR", "wL", 10)],
}
# Hoeveel er hoogstens van elke groep in de bibliotheek gaan, zodat T-shirts niet de overhand krijgen.
GROUPS = {"T-Shirts": 1500, "Jackets": 900, "Sweaters": 900, "Pants": 900, "Coats": 800, "Tops": 700, "Blouses": 700, "Day Dresses": 700,
          "Blazers": 625, "Shorts": 600, "Cardigans": 526, "Sweatshirts": 518, "Jeans": 512, "Knee Length Skirts": 450, "Tank Tops": 450,
          "Skinny Jeans": 450, "Mini Skirts": 350, "Cocktail Dresses": 350, "Boyfriend Jeans": 278, "Vests": 264, "Leggings": 250, "Hoodies": 240,
          "Capri & Cropped Pants": 200, "Long Skirts": 200, "Straight Leg Jeans": 126, "Tunics": 100, "Flared Jeans": 71, "Bootcut Jeans": 51, "Wide Leg Jeans": 27}
MEN = ("Jeans", "Shirt", "Jacket", "Pants", "Shorts", "Coat", "Sweater", "Blazer", "Hoodie", "Sweatshirt", "Vest", "Tank")

swap = lambda n: n if n == "gM" else n[:-1] + {"L": "R", "R": "L"}.get(n[-1], n[-1])
FLIP = [AT[swap(n)] if n[-1] in "LR" else i for i, n in enumerate(NAMES)]


def mirror(kind):
    """Voor elk punt van de omtrek: welk punt zijn spiegelbeeld is."""
    start, n = {}, 0
    for a, b, count in SEGMENTS[kind]: start[a, b] = n, count; n += count
    out = np.zeros(n, int)
    for a, b, count in SEGMENTS[kind]:
        q, c = start[swap(b), swap(a)]
        out[start[a, b][0]:start[a, b][0] + count] = (q + c - np.arange(count)) % n
    return out


MIRROR = {k: mirror(k) for k in SEGMENTS}


def silhouette(photo):
    """Masker van een stuk op een witte achtergrond, of niets als de achtergrond niet wit is."""
    h, w = photo.shape[:2]
    if min(h, w) < 150 or (photo[[0, 0, -1, -1], [0, -1, 0, -1]].min(1) > 240).sum() < 3: return None
    framed, fill = cv2.copyMakeBorder(photo, 1, 1, 1, 1, cv2.BORDER_CONSTANT, value=(255,) * 3), np.zeros((h + 4, w + 4), np.uint8)
    cv2.floodFill(framed, fill, (0, 0), 0, (5,) * 3, (5,) * 3, cv2.FLOODFILL_MASK_ONLY | (255 << 8) | cv2.FLOODFILL_FIXED_RANGE)
    mask = cv2.morphologyEx(255 - fill[2:-2, 2:-2], cv2.MORPH_OPEN, np.ones((3, 3)))
    return mask if .12 < (mask > 0).mean() < .85 else None


def points(net, photo, mask):
    """Punten in pixels, hoe ver de gewone en de gespiegelde blik uit elkaar liggen, en de soort."""
    w, seen, back = mask.shape[1], [], []
    for flip in (False, True):
        a, m = (photo[:, ::-1], mask[:, ::-1]) if flip else (photo, mask)
        x, o, side = prep(np.ascontiguousarray(a), np.ascontiguousarray(m)); seen.append(x); back.append((o, side))
    with torch.no_grad(): heat, family, _ = net(tens(np.stack(seen))); at, _ = decode(heat)
    a, b = (p * side + o for p, (o, side) in zip(at.numpy(), back))
    b = np.c_[w - 1 - b[:, 0], b[:, 1]][FLIP]
    ys, xs = np.nonzero(mask > 127)
    return (a + b) / 2, np.linalg.norm(a - b, axis=1) / 2 / max(np.ptp(xs), np.ptp(ys)), family.mean(0).numpy()


def outline(net, photo, mask):
    """De omtrek in vaste volgorde: (soort, punten), of niets als het netwerk te veel twijfelt."""
    at, doubt, family = points(net, photo, mask)
    kind = "tbs"[int(family[:3].argmax())]; shape = "v" if kind == "t" and family[3] < 0 else kind
    line = max(cv2.findContours((mask > 127).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)[0], key=cv2.contourArea)[:, 0].astype(float)
    if cv2.contourArea(line.astype(np.float32), True) > 0: line = line[::-1]
    n, size, names = len(line), np.ptp(line, 0).max(), [a for a, *_ in SEGMENTS[shape]]
    known = [x for x in names if x[0] != "g"]; ids = [AT[f"{kind}.{x}"] for x in known]
    if np.sort(doubt[ids])[-3:].mean() > .09: return None
    where = {}
    for name, i in zip(known, ids):
        d = np.linalg.norm(line - at[i], axis=1); where[name] = int(d.argmin())
        if d.min() / size > .09: return None
    # De kier tussen mouw en lijf, of tussen de pijpen: het diepste punt van de omtrek tussen boord en zoom.
    for gap, a, b in (("gL", "ciL", "hL"), ("gR", "hR", "ciR"), ("gM", "hiL", "hiR")):
        if gap not in names: continue
        length = (where[b] - where[a]) % n
        if not 3 <= length <= n * .75: return None
        walk = (where[a] + np.arange(length + 1)) % n; e = line[walk[-1]] - line[walk[0]]
        depth = np.abs((line[walk] - line[walk[0]]) @ [-e[1], e[0]]) / max(np.linalg.norm(e), 1.) * (1 - .15 * np.abs(np.linspace(0, 1, length + 1) - .5))
        where[gap] = int(walk[min(max(int(depth.argmax()), 1), length - 1)])
    go = [(where[x] - where[names[0]]) % n for x in names]
    if any(b <= a for a, b in zip(go, go[1:])): return None
    out = []
    for (_, _, count), a, b in zip(SEGMENTS[shape], go, go[1:] + [n]):
        part = line[(where[names[0]] + np.arange(a, b + 1)) % n]; d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(part, axis=0), axis=1))]
        t = np.linspace(0, d[-1], count, endpoint=False); out.append(np.c_[np.interp(t, d, part[:, 0]), np.interp(t, d, part[:, 1])])
    return shape, np.vstack(out)


def upright(line, kind):
    """Links en rechts gemiddeld, rechtop en op vaste maat; en hoe ongelijk het stuk was."""
    m = line[MIRROR[kind]] * [-1, 1]; a, b = m - m.mean(0), line - line.mean(0)
    u, _, v = np.linalg.svd(a.T @ b); turn = (u * [1, np.sign(np.linalg.det(u @ v))]) @ v
    even = (a @ turn * ((a @ turn * b).sum() / (a ** 2).sum()) + b) / 2
    across = even[MIRROR[kind]] - even; far = across[np.linalg.norm(across, axis=1).argmax()]
    h = (across * np.where(across @ far < 0, -1, 1)[:, None]).sum(0); h /= np.linalg.norm(h); h = h if h[0] > 0 else -h
    level = np.array([[h[0], -h[1]], [h[1], h[0]]]); out = (even - even.mean(0)) @ level
    out = (out + out[MIRROR[kind]] * [-1, 1]) / 2; size = np.sqrt((out ** 2).sum(1).mean())
    return out / size, np.abs((b - even.mean(0)) @ level - out).max() / size


def collect(job):
    data, model, part, parts = job
    torch.set_num_threads(1); net = Net(); net.load_state_dict(torch.load(model)); net.eval(); count, out = {}, []
    for path in sorted(glob.glob(f"{data}/pv/*.parquet")):
        f = pq.ParquetFile(path)
        for g in range(f.num_row_groups):
            names = f.read_row_group(g, columns=["category"]).column(0).to_pylist()
            want = [i for i, c in enumerate(names) if (g + i) % parts == part and (c in GROUPS or c.startswith("Men's") and any(w in c for w in MEN))]
            for r in f.read_row_group(g, columns=["image", "category"]).take(want).to_pylist() if want else []:
                c = r["category"]
                if count.get(c, 0) * parts >= GROUPS.get(c, 999): continue
                count[c] = count.get(c, 0) + 1; photo = cv2.imdecode(np.frombuffer(r["image"]["bytes"], np.uint8), 1)
                mask = None if photo is None else silhouette(photo); found = None if mask is None else outline(net, photo, mask)
                if not found: continue
                kind, line = found; shape, uneven = upright(line, kind)
                neck = (shape[0, 1] - shape[-16:, 1].min()) / max(np.linalg.norm(shape[-16] - shape[0]), .01)
                if uneven <= .2 and not (kind in "tv" and neck > .9): out.append((kind, shape))  # een hoge hals is meestal een hoofd
    return out


def group(shapes, kind, rng, rounds=25):
    """k-means: gelijkende vormen samen tot een gemiddelde van minstens drie stukken."""
    x = np.array(shapes); x -= x.mean(1, keepdims=True); x /= np.sqrt((x ** 2).sum(2).mean(1))[:, None, None]
    f = x.reshape(len(x), -1); c = [f[rng.integers(len(f))]]; d = ((f - c[0]) ** 2).sum(1)
    for _ in range(min(MOST, len(x) // 6) - 1): c.append(f[rng.choice(len(f), p=d / d.sum())]); d = np.minimum(d, ((f - c[-1]) ** 2).sum(1))
    c = np.array(c)
    for _ in range(rounds):
        near = ((f ** 2).sum(1)[:, None] - 2 * f @ c.T + (c ** 2).sum(1)).argmin(1)
        c = np.array([f[near == j].mean(0) for j in range(len(c)) if (near == j).sum() >= 3])
    p = c.reshape(len(c), -1, 2)
    return (p + p[:, MIRROR[kind]] * [-1, 1]) / 2


def main(data, model, parts=4):
    with Pool(parts) as pool: found = sum(pool.map(collect, [(data, model, i, parts) for i in range(parts)]), [])
    save(found)


def save(found, out=OUT):
    rng = np.random.default_rng(0); shapes = {k: group([s for kind, s in found if kind == k], k, rng) for k in SEGMENTS}
    q = np.concatenate([np.round(shapes[k] * SCALE).clip(-127, 127).astype(np.int8).ravel() for k in SEGMENTS])
    kinds = 'Record<"t" | "v" | "b" | "s", '
    out.write_text(f"""// Gemaakt door ml/shapes.py; niet met de hand aanpassen.
// Elke vorm is het gemiddelde van minstens drie bestaande stukken: alleen een omtrek, geen foto.
/** De omtrek in vaste stukjes: [van, naar, aantal punten]. n = hals, s = schouder, co/ci = boord, g = kier, h = zoom, w = taille, ho/hi = pijp. */
export const SEGMENTS: {kinds}[string, string, number][]> = {json.dumps(SEGMENTS)};
export const SHAPES: {{ scale: number; count: {kinds}number> }} = {json.dumps(dict(scale=SCALE, count={k: len(v) for k, v in shapes.items()}))};
export const SHAPES_INT8 = "{base64.b64encode(q.tobytes()).decode()}";
""")
    print(len(found), "stukken ->", {k: len(v) for k, v in shapes.items()}, out.stat().st_size // 1024, "kB")


if __name__ == "__main__": main(sys.argv[1], sys.argv[2], *map(int, sys.argv[3:4]))
