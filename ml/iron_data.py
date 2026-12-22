"""Oefenvoorbeelden voor het strijkmodel: kreukels van opdruk leren onderscheiden.

Bij een effen kledingstuk is elk zacht helderheidsverschil een kreukel, plooi of schaduw.
Die echte kreukels leggen we over strepen, ruiten, letters en opdrukken heen. Omdat we ze
er zelf op gelegd hebben, weten we precies wat eraf moet. Naden, zakken en stofstructuur
zijn scherper dan kreukels en horen dus bij het kledingstuk; die moeten blijven.
"""
import cv2
import numpy as np

import labels as L

SIDE = 256
SOFT = 1.5  # zo vaag (in punten op 256) moet iets minstens zijn om kreukel te heten


def luma(rgb):
    return rgb @ np.array([.2126, .7152, .0722], np.float32)


def blur(v, m, s):
    """Vervagen zonder dat de achtergrond meetelt."""
    return cv2.GaussianBlur(v * m, (0, 0), s) / np.maximum(cv2.GaussianBlur(m, (0, 0), s), 1e-3)


def split(rgb, m):
    """Effen stuk -> zachte helderheid (kreukels) en de rest (naden, structuur), beide logaritmisch."""
    y = np.log(luma(rgb) + 0.02)
    # Labels, knopen, koordjes en gaten wijken plaatselijk sterk af: dat zijn geen kreukels.
    fill = np.where(m > .5, y, np.median(y[m > .5])).astype(np.float32)
    around = cv2.resize(cv2.medianBlur(cv2.resize(fill, (SIDE // 2, SIDE // 2), interpolation=cv2.INTER_AREA), 5), (SIDE, SIDE))
    around = cv2.resize(cv2.medianBlur((np.clip(cv2.resize(around, (64, 64), interpolation=cv2.INTER_AREA) / 4 + 1, 0, 1) * 255).astype(np.uint8), 9), (SIDE, SIDE), interpolation=cv2.INTER_LINEAR).astype(np.float32) / 255 * 4 - 4
    odd = cv2.dilate((np.abs(fill - around) > .42).astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    soft = blur(np.where(odd, around, y).astype(np.float32), m, SOFT)
    return (soft - (soft * m).sum() / m.sum()) * m, (y - soft) * m


def drawn(rng, n):
    """Zelfgetekend patroon: effen, strepen, ruiten, stippen, vlakken of letters."""
    dull = rng.random(3) * .8 + .08
    grey = np.full(3, rng.random() * .85 + .06)
    pick = lambda: np.clip(grey * (1 + rng.normal(0, .04, 3)) if rng.random() < .5 else rng.random(3) * .85 + .07 if rng.random() < .6 else dull, .03, 1)
    a = np.ones((n, n, 3), np.float32) * pick().astype(np.float32)
    kind = rng.choice(["effen", "streep", "ruit", "stip", "vlak", "letters", "blok"], p=[.24, .18, .14, .1, .14, .14, .06])
    c = [tuple(float(v) for v in pick()) for _ in range(3)]
    if kind in ("streep", "ruit"):
        yy, xx = np.mgrid[:n, :n]; ang = rng.choice([0, np.pi / 2]) + rng.normal(0, .12)
        step, share = rng.uniform(5, 44), rng.uniform(.15, .6)
        on = lambda t: ((xx * np.cos(t) + yy * np.sin(t)) / step) % 1 < share
        a[on(ang)] = c[0]
        if kind == "ruit":
            other = on(ang + np.pi / 2); a[other] = a[other] * .5 + np.array(c[1], np.float32) * .5
    elif kind == "stip":
        step, r = rng.integers(9, 34), rng.uniform(.15, .38)
        for y in range(0, n + step, step):
            for x in range(0, n + step, step):
                cv2.circle(a, (int(x + (y // step % 2) * step / 2), y), max(1, int(step * r)), c[0], -1, cv2.LINE_AA)
    elif kind == "vlak":
        for _ in range(rng.integers(1, 9)):
            p = (rng.normal(n / 2, n / 5, 2) + rng.normal(0, rng.uniform(8, 40), (rng.integers(3, 8), 2))).astype(np.int32)
            cv2.fillPoly(a, [cv2.convexHull(p)], c[rng.integers(3)], cv2.LINE_AA)
    elif kind == "letters":
        for _ in range(rng.integers(1, 4)):
            t = "".join(rng.choice(list("ABCDEFGHKLMNOPRSTUVWXYZ0123456789"), rng.integers(2, 9)))
            ink = np.zeros((n, n), np.uint8)
            cv2.putText(ink, t, (int(rng.integers(20, 110)), int(rng.integers(70, 210))), int(rng.integers(0, 8)), rng.uniform(.6, 2.6), 255, int(rng.integers(1, 9)), cv2.LINE_AA)
            k = ink[..., None].astype(np.float32) / 255
            a = a * (1 - k) + np.array(c[rng.integers(3)], np.float32) * k
    elif kind == "blok":
        a[int(rng.integers(60, 190)):] = c[0]
        if rng.random() < .5: a[:, :int(rng.integers(40, 90))] = c[1]
    if rng.random() < .5: a = cv2.GaussianBlur(a, (0, 0), rng.uniform(.4, .9))
    return a


def flattened(rgb, m):
    """Echte opdruk, met de eigen kreukels eruit: gelijke kleuren worden een vlak."""
    ys, xs = np.where(m > .5)
    crop = rgb[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    fill = np.median(rgb[m > .5], 0)
    crop = np.where(m[ys.min():ys.max() + 1, xs.min():xs.max() + 1, None] > .5, crop, fill)
    flat = cv2.pyrMeanShiftFiltering((cv2.resize(crop, (SIDE, SIDE), interpolation=cv2.INTER_AREA) * 255).astype(np.uint8), 6, 26)
    return flat.astype(np.float32) / 255


def washed(rgb, m):
    """Spijkerstof met verwassen plekken; alleen de grove verkleuring blijft over."""
    y = np.where(m[..., None] > .5, rgb, np.median(rgb[m > .5], 0)).astype(np.float32)
    return np.clip(cv2.GaussianBlur(y, (0, 0), 9), .02, 1)


class Examples:
    def __init__(self, data, split_id, seed):
        m = data.meta
        ok = (m["source"] == 0) & (m["split"] == split_id)
        self.data, self.rng = data, np.random.default_rng(seed)
        # Verwassen plekken op spijkerstof horen erbij: die doet alleen mee als 'opdruk'.
        denim = (m["material"] == L.MATERIALS.index("denim")) | m["allowed"][:, L.TYPES.index("jeans")]
        self.plain = np.where(ok & ~denim & (m["pattern"] == L.PATTERNS.index("solid")))[0]
        self.denim = np.where(ok & denim)[0]
        self.print = np.where(ok & (m["pattern"] > 0))[0]

    def get(self, i):
        up = lambda v: cv2.resize(np.asarray(v), (SIDE, SIDE), interpolation=cv2.INTER_CUBIC)
        m = cv2.erode((up(self.data.mask[i]) > 127).astype(np.uint8), np.ones((3, 3), np.uint8)).astype(np.float32)
        return up(self.data.img[i]).astype(np.float32) / 255, m

    def one(self):
        """-> beeld (4, 256, 256: kleur en masker), kreukels (256, 256)"""
        r = self.rng
        while True:
            rgb, m = self.get(r.choice(self.plain))
            if m.mean() < .08 or luma(rgb)[m > .5].mean() < .12: continue  # op zwarte stof is vooral ruis te zien
            soft, sharp = split(rgb, m)
            if np.abs(soft).max() < 1 and soft[m > .5].std() < .17: break  # anders toch een patroon
        k = r.random()
        if k < .4: art = flattened(*self.get(r.choice(self.print)))
        elif k < .5: art = washed(*self.get(r.choice(self.denim)))
        else: art = drawn(r, SIDE)
        soft = soft * r.uniform(.6, 1.9)
        if r.random() < .5: soft = soft[:, ::-1]; sharp = sharp[:, ::-1]; m = m[:, ::-1]
        if r.random() < .25: soft, sharp, m = soft.T, sharp.T, m.T
        # Donkere stof laat kreukels als glans zien; heel lichte loopt vast op wit.
        x = np.clip(art * np.exp(soft + sharp * r.uniform(.5, 1.2))[..., None] * r.uniform(.8, 1.15), 0, 1)
        x = np.clip(x + r.normal(0, r.uniform(0, .012), x.shape), 0, 1).astype(np.float32) * m[..., None]
        return np.concatenate([x, m[..., None]], 2).transpose(2, 0, 1).copy(), soft.astype(np.float32).copy()


if __name__ == "__main__":
    # python iron_data.py <datamap> <uitvoer> <aantal> <split> <seed>: vooraf maken scheelt tijd bij het trainen.
    import sys
    import train as T
    root, out, n, part, seed = sys.argv[1], sys.argv[2], *map(int, sys.argv[3:6])
    cv2.setNumThreads(1)
    ex = Examples(T.Data(root), part, seed)
    with open(out, "wb") as f:
        for i in range(n):
            x, s = ex.one()
            f.write(np.concatenate([np.round(x * 255), np.clip(np.round(s * 80) + 128, 0, 255)[None]]).astype(np.uint8).tobytes())
            if i % 200 == 199: print(i + 1, flush=True)
