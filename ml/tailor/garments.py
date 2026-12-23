"""Tekent oefenkleding waarvan we de herkenningspunten precies weten.

Echte foto's hebben geen punten. Daarom maken we eindeloos veel platte kledingstukken met willekeurige
maten, houdingen en stoffen (lapjes uit echte foto's), en onthouden waar schouders, oksels en zomen zitten.
"""
import cv2
import numpy as np

TOP = "nL nR nB nF sL sR aL aR coL ciL coR ciR eoL eiL eoR eiR wL wR hL hC hR".split()
BOTTOM = "wL wR wF hipL hipR cr koL kiL kiR koR hoL hiL hiR hoR".split()
SKIRT = "wL wR wF hL hC hR".split()
NAMES = [f"t.{n}" for n in TOP] + [f"b.{n}" for n in BOTTOM] + [f"s.{n}" for n in SKIRT]
AT = {n: i for i, n in enumerate(NAMES)}
R = 192  # tekenvlak


def curve(P, n=10):
    P = np.asarray(P, float)
    if len(P) < 3: return P
    Q = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]]); t = np.linspace(0, 1, n, endpoint=False)[:, None]; out = []
    for i in range(1, len(Q) - 2):
        p, a, b, q = Q[i - 1:i + 3]
        out.append(.5 * (2 * a + (b - p) * t + (2 * p - 5 * a + 4 * b - q) * t ** 2 + (3 * a - p - 3 * b + q) * t ** 3))
    return np.vstack(out + [P[-1:]])


class Cloth:
    """Eén stof: lapje uit een echte foto, effen, streep, ruit of stip."""
    def __init__(s, g, patches):
        k = g.random(); base = np.array(cv2.cvtColor(np.uint8([[[g.integers(180), g.integers(0, 200), int(np.clip(g.normal(130, 70), 12, 250))]]]), cv2.COLOR_HSV2BGR)[0, 0], float)
        if g.random() < .35: base = np.full(3, g.uniform(10, 245)) + g.normal(0, 5, 3)
        n = 256; yy, xx = np.mgrid[:n, :n].astype(np.float32)
        if k < .5 and len(patches):
            p = patches[g.integers(len(patches))].astype(np.float32); p = np.hstack([p, p[:, ::-1]]); p = np.vstack([p, p[::-1]]); t = cv2.resize(p, (n, n))
            if g.random() < .5: t = (t - t.mean((0, 1))) * g.uniform(.5, 1.3) + base
        else:
            t = np.tile(base, (n, n, 1)).astype(np.float32); c2 = np.clip(base + g.normal(0, 90, 3), 0, 255)
            if k > .62:
                per, w = g.uniform(6, 44), g.uniform(.2, .8); a = ((yy / per) % 1 < w).astype(np.float32)[..., None]; b = ((xx / per) % 1 < w).astype(np.float32)[..., None]
                if k < .8: t = t * (1 - a) + c2 * a
                elif k < .86: t = t * (1 - b) + c2 * b
                elif k < .95: t = t * (1 - .5 * a) + c2 * .5 * a; t = t * (1 - .5 * b) + c2 * .5 * b
                else:
                    r = (((xx % per) - per / 2) ** 2 + ((yy % per) - per / 2) ** 2 < (per * .28) ** 2)[..., None]; t = np.where(r, c2, t)
            t = t + cv2.resize(g.normal(0, g.uniform(2, 14), (n // 2, n // 2, 1)).astype(np.float32), (n, n))[..., None] * g.uniform(.2, 1)
        s.t = np.clip(t, 0, 255).astype(np.float32); s.base = s.t.mean((0, 1)); s.scale = g.uniform(.7, 1.7)

    def lay(s, ang, off, dark=0):
        c, d = np.cos(ang) * s.scale, np.sin(ang) * s.scale; M = np.float32([[c, -d, off[0]], [d, c, off[1]]])
        return cv2.warpAffine(s.t, M, (R, R), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_WRAP) * (1 - dark)


class Draw:
    def __init__(s, g, patches):
        s.g, s.im, s.al, s.pt = g, np.zeros((R, R, 3), np.float32), np.zeros((R, R), np.float32), {}
        s.cloth, s.other = Cloth(g, patches), Cloth(g, patches)
        # zacht golvende vervorming: niemand legt zijn trui precies recht neer
        s.w = [(g.normal(0, .0085, 2), g.uniform(1, 5, 2), g.uniform(0, 6.3)) for _ in range(5)]

    def fit(s, pts):
        """Schaal en houding vastleggen zodat alles in beeld past."""
        g = s.g; P = np.array(pts); a = np.radians(g.normal(0, 4) if g.random() < .8 else g.uniform(-14, 14)); s.rot = np.array([[np.cos(a), -np.sin(a)], [np.sin(a), np.cos(a)]])
        s.per = g.normal(0, .0011, 2) if g.random() < .6 else np.zeros(2); s.ani = np.array([g.uniform(.93, 1.07), 1]); s.mid = (P.min(0) + P.max(0)) / 2; s.sc, s.sh = 1, 0
        Q = s.map(P); lo, hi = Q.min(0), Q.max(0); s.sc = (R - 30) / max(hi - lo); s.sh = R / 2 - (lo + hi) / 2 * s.sc

    def map(s, P):
        P = (np.atleast_2d(np.asarray(P, float)) - s.mid) * s.ani @ s.rot.T; P = P / (1 + P @ s.per)[:, None]; L = 100
        for amp, f, ph in s.w: P = P + amp * L * np.sin(P @ f[:, None] / L * 2 + ph)
        return P * s.sc + s.sh

    def paint(s, poly, ang=0, dark=0, other=False, solid=None, mask=True):
        q = s.map(poly); m = np.zeros((R, R), np.uint8); cv2.fillPoly(m, [np.round(q * 16).astype(np.int32)], 255, cv2.LINE_AA, 4); a = m.astype(np.float32)[..., None] / 255
        t = np.full((R, R, 3), solid, np.float32) if solid is not None else (s.other if other else s.cloth).lay(ang, s.g.uniform(0, 200, 2), dark)
        s.im = s.im * (1 - a) + t * a
        if mask: s.al = np.maximum(s.al, a[..., 0])
        return a

    def line(s, P, w=1.0, v=-40, blur=.6):
        m = np.zeros((R, R), np.float32); cv2.polylines(m, [np.round(s.map(P) * 16).astype(np.int32)], False, 1.0, max(1, int(round(w))), cv2.LINE_AA, 4)
        if blur: m = cv2.GaussianBlur(m, (0, 0), blur)
        s.im = np.clip(s.im + m[..., None] * v, 0, 255)

    def folds(s, area, n):
        """Plooien als een reliëf met licht van opzij: we weten dus precies welke schaduw erbij kwam."""
        g = s.g; q = s.map(area); lo, hi = q.min(0), q.max(0); H = np.zeros((R, R), np.float32); lay = [np.zeros((R, R), np.float32) for _ in range(3)]
        for _ in range(n):
            a = g.uniform(lo, hi); L = g.uniform(8, 75); t = g.normal(np.pi / 2, .75); b = a + L * np.array([np.cos(t), np.sin(t)]); c = (a + b) / 2 + g.normal(0, 7, 2)
            k = np.zeros((R, R), np.float32); cv2.polylines(k, [np.round(curve([a, c, b], 6) * 16).astype(np.int32)], False, float(g.normal(0, 1)), int(g.integers(1, 4)), cv2.LINE_AA, 4); lay[g.integers(3)] += k
        for k, w in zip(lay, (1.3, 2.6, 5.5)): H += cv2.GaussianBlur(k, (0, 0), w * g.uniform(.7, 1.4)) * w * 2.2
        up = lambda a, b: cv2.resize(g.normal(0, 1, (g.integers(a, b), g.integers(a, b))).astype(np.float32), (R, R), interpolation=cv2.INTER_CUBIC)
        H += up(5, 14) * g.uniform(0, 1.6) + up(3, 7) * g.uniform(0, 3); th = g.normal(-2.2, .8); dx, dy = cv2.Sobel(H, cv2.CV_32F, 1, 0, ksize=3) / 8, cv2.Sobel(H, cv2.CV_32F, 0, 1, ksize=3) / 8
        S = (dx * np.cos(th) + dy * np.sin(th)) * g.uniform(.25, 1.1); S = S + np.minimum(0, H - cv2.GaussianBlur(H, (0, 0), 6)) * g.uniform(0, .09); a = g.uniform(0, 6.3); yy, xx = np.mgrid[:R, :R] / R - .5
        s.sh2 = np.exp(np.clip(S, -.9, .5) + (np.cos(a) * xx + np.sin(a) * yy) * g.uniform(0, .5) + up(3, 5) * g.uniform(0, .1)).astype(np.float32); s.im = np.clip(s.im * s.sh2[..., None], 0, 255)

    def finish(s, fam):
        """Uitknipfoutjes, belichting en uitsnede naar 128 x 128 met masker."""
        g = s.g; al = s.al.copy(); im = s.im * g.uniform(.65, 1.25) * (1 + g.normal(0, .06, 3)) + g.normal(0, 8); bg = Cloth(g, [])
        for _ in range(g.poisson(.7)):
            ys, xs = np.nonzero(al > .5); k = g.integers(len(ys)); edge = np.zeros((R, R), np.uint8); e = cv2.morphologyEx((al > .5).astype(np.uint8), cv2.MORPH_GRADIENT, np.ones((3, 3), np.uint8)); ey, ex = np.nonzero(e); k = g.integers(len(ey))
            cv2.ellipse(edge, (int(ex[k]), int(ey[k])), (int(g.integers(2, 22)), int(g.integers(2, 9))), g.uniform(0, 180), 0, 360, 255, -1, cv2.LINE_AA); q = cv2.GaussianBlur(edge.astype(np.float32) / 255, (0, 0), 1)
            if g.random() < .6: add = q * (1 - al); im = im * (1 - add[..., None]) + bg.t[:R, :R] * add[..., None]; al = np.maximum(al, q)
            elif g.random() < .4: al = al * (1 - q * .9)
        if g.random() < .5: al = np.clip((cv2.GaussianBlur(al, (0, 0), g.uniform(.6, 2)) - g.uniform(.3, .6)) * 5 + .5, 0, 1)
        im = np.clip(im + g.normal(0, g.uniform(0, 6), im.shape), 0, 255)
        if g.random() < .4: im = cv2.GaussianBlur(im.astype(np.float32), (0, 0), g.uniform(.4, 1.2))
        ys, xs = np.nonzero(al > .5)
        if len(ys) < 400: return None
        lo, hi = np.array([xs.min(), ys.min()], float), np.array([xs.max() + 1, ys.max() + 1], float); side = max(hi - lo) * g.uniform(1.03, 1.12); c = (lo + hi) / 2 + g.normal(0, .008, 2) * side; o = c - side / 2; f = 128 / side
        M = np.float32([[f, 0, -o[0] * f], [0, f, -o[1] * f]]); I = cv2.warpAffine(im.astype(np.float32), M, (128, 128), flags=cv2.INTER_AREA if f < 1 else cv2.INTER_LINEAR); A = cv2.warpAffine(al.astype(np.float32), M, (128, 128)); S = np.log(cv2.warpAffine(s.sh2, M, (128, 128), flags=cv2.INTER_AREA if f < 1 else cv2.INTER_LINEAR, borderValue=1).clip(.05, 5)); S = (S - S[A > .5].mean()) * (A > .3); I = I * (A > .3)[..., None]
        Y = np.full((len(NAMES), 2), np.nan, np.float32)
        for n, p in s.pt.items(): Y[AT[f"{fam}.{n}"]] = ((s.map(p)[0] - o) / side)
        return np.dstack([np.clip(I, 0, 255)[..., ::-1], A * 255]).astype(np.uint8), Y, np.clip(S * 80, -127, 127).astype(np.int8)


def top(g, patches):
    d = Draw(g, patches); dress = g.random() < .16; coat = not dress and g.random() < .12
    s, n = g.uniform(16, 26), g.uniform(5.5, 12); n = min(n, s * .62); drop = g.uniform(1, 9) + (4 if g.random() < .2 else 0); ad = g.uniform(14, 28); c = s + g.uniform(-3.5, 5.5)
    L = g.uniform(70, 125) if dress or coat else g.uniform(38, 82); wst = c * g.uniform(.74, 1.03); hem = c * (g.uniform(.95, 2.1) if dress else g.uniform(.8, 1.28)); wy = drop + ad + (L - drop - ad) * g.uniform(.25, .55)
    ln = "none" if g.random() < .15 else "short" if g.random() < .42 else "mid" if g.random() < .18 else "long"
    if coat: ln = "long"
    SL = {"none": 0, "short": g.uniform(7, 28), "mid": g.uniform(30, 44), "long": g.uniform(48, 68)}[ln]; bic = ad * g.uniform(.72, 1.0); cuf = {"none": 0, "short": bic * g.uniform(.72, 1.02), "mid": bic * g.uniform(.55, .9), "long": g.uniform(6.5, 13)}[ln]
    th0 = np.radians(g.uniform(25, 82) if ln == "short" else g.choice([g.uniform(-4, 14), g.uniform(10, 45), g.uniform(35, 80)])); same = g.random() < .8
    p = {}; pose = {}
    for k, sg in (("L", -1), ("R", 1)):
        j = lambda v, e=.7: v + g.normal(0, e)
        p["n" + k] = (sg * n, j(0, .4)); p["s" + k] = (sg * j(s), j(drop)); p["a" + k] = (sg * j(c), j(drop + ad, 1)); p["w" + k] = (sg * j(wst), wy); p["h" + k] = (sg * j(hem), j(L, 1))
        if ln == "none": p["s" + k] = (sg * j(max(n + 2.2, s * g.uniform(.55, .95))), j(drop * .7)); continue
        th = th0 + g.normal(0, .07) if same else np.radians(g.uniform(-4, 80)); bend = g.normal(0, .12) if g.random() < .6 else g.uniform(-.9, .9)
        if ln == "short": bend = 0
        S, A = np.array(p["s" + k]), np.array(p["a" + k]); u = np.array([sg * np.sin(th), np.cos(th)]); nn = np.array([-u[1] * sg, u[0] * sg]); nn = nn if nn @ (A - S) > 0 else -nn
        E = S + u * SL * .5; u2 = np.array([sg * np.sin(th + bend), np.cos(th + bend)]); n2 = np.array([-u2[1] * sg, u2[0] * sg]); n2 = n2 if n2 @ nn > 0 else -n2; C = E + u2 * SL * .5; we = (bic * .45 + cuf * .55) if ln != "short" else (bic + cuf) / 2; nm = (nn + n2) / np.linalg.norm(nn + n2)
        p["eo" + k], p["co" + k] = E, C; p["ei" + k] = E + nm * we; p["ci" + k] = C + n2 * cuf; pose[k] = (th, th + bend)
        if ln == "short" and (np.array(p["ci" + k]) - A) @ u < 2: p["ci" + k] = tuple(A + u * g.uniform(2, 6))
        if ln == "short": p["ei" + k] = (A + np.array(p["ci" + k])) / 2
    kind = g.choice(["round", "vee", "shirt", "polo", "roll", "hood", "lapel", "boat"], p=[.33, .15, .18, .06, .08, .08, .08, .04])
    if ln == "none" and kind in ("hood", "roll", "lapel"): kind = "round"
    dep = {"round": g.uniform(3, 14), "vee": g.uniform(8, 28), "shirt": g.uniform(3, 14), "polo": g.uniform(4, 12), "roll": g.uniform(1, 4), "hood": g.uniform(3, 12), "lapel": g.uniform(18, 40), "boat": g.uniform(2, 5)}[kind]; dep = min(dep, L * .5)
    p["nF"] = (g.normal(0, .7), dep); p["nB"] = (0, g.uniform(-1.2, 2.4)); hc = g.choice([0, g.uniform(0, 3), g.uniform(2, 9), -g.uniform(0, 4)]); p["hC"] = (g.normal(0, .6), L + hc)
    hood = kind == "hood"; hh, hw = g.uniform(14, 32), n * g.uniform(1.1, 1.9); roll = g.uniform(5, 18)
    neckL, neckR = np.array(p["nL"]), np.array(p["nR"]); v = 1.0 if kind in ("vee", "lapel", "shirt", "polo") else 0
    t = np.linspace(-1, 1, 21); sh = (1 - np.abs(t)) if v else np.sqrt(np.maximum(0, 1 - np.abs(t) ** 2.3)); front = np.stack([np.interp(t, [-1, 0, 1], [neckL[0], p["nF"][0], neckR[0]]), np.interp(t, [-1, 1], [neckL[1], neckR[1]]) * (1 - sh) + p["nF"][1] * sh], 1)
    back = curve([neckL, p["nB"], neckR]); side = lambda k: curve([p["a" + k], p["w" + k], p["h" + k]]); bot = curve([p["hL"], ((p["hL"][0] + p["hC"][0]) / 2, p["hL"][1] * .4 + p["hC"][1] * .6), p["hC"], ((p["hR"][0] + p["hC"][0]) / 2, p["hR"][1] * .4 + p["hC"][1] * .6), p["hR"]])
    hole = {k: curve([p["s" + k], (p["s" + k][0] * .5 + p["a" + k][0] * .5 - (1 if k == "R" else -1) * g.uniform(0, 3), p["s" + k][1] * .45 + p["a" + k][1] * .55), p["a" + k]]) for k in "LR"}
    body = np.vstack([[p["sL"]], front, hole["R"], side("R")[1:], bot[::-1][1:], side("L")[::-1][1:], hole["L"][::-1][1:-1]])
    sl = {k: np.vstack([curve([p["s" + k], np.array(p["s" + k]) * .5 + np.array(p["eo" + k]) * .5 + g.normal(0, .5, 2), p["eo" + k], p["co" + k]]), curve([p["ci" + k], p["ei" + k], p["a" + k]]), hole[k][::-1][1:]]) for k in pose}
    ext = [body, back] + list(sl.values()); 
    if hood: H = np.vstack([[neckL + (0, 2)], curve([neckL, (-hw, -hh * .45), (-hw * .5, -hh * .95), (hw * .5, -hh * .95), (hw, -hh * .45), neckR]), [neckR + (0, 2)], front[::-1]]); ext.append(H)
    if kind == "roll": H = np.array([neckL + (0, 1), (-n * g.uniform(.8, 1), -roll), (n * g.uniform(.8, 1), -roll), neckR + (0, 1), (0, dep + 1)]); ext.append(H)
    if g.random() < .14 and not hood: K = np.array([(-n * 1.25, 3), (-1.5, -7), (-1, -14), (1, -14), (1.5, -7), (n * 1.25, 3)]); ext.append(K)
    else: K = None
    d.fit(np.vstack(ext)); under = g.random() < .5; dk = g.uniform(.1, .5)
    if K is not None: d.paint(K, solid=g.uniform(5, 230) * np.ones(3), mask=True)
    d.paint(np.vstack([back, front[::-1]]), dark=dk, other=g.random() < .25)
    if g.random() < .3: d.paint(np.array([(-1.6, p["nB"][1] + .6), (1.6, p["nB"][1] + .6), (1.6, p["nB"][1] + 2.4), (-1.6, p["nB"][1] + 2.4)]), solid=g.uniform(0, 250) * np.ones(3), mask=False)
    if hood and g.random() < .5: d.paint(H, dark=g.uniform(0, .25)); hood = False
    contrast = g.random() < .12
    def arms():
        for k in sl:
            d.paint(sl[k], ang=-(1 if k == "R" else -1) * pose[k][0], dark=g.uniform(-.06, .16), other=contrast)
            co, ci = np.array(p["co" + k]), np.array(p["ci" + k]); up = (np.array(p["eo" + k]) - co); up = up / np.linalg.norm(up) * g.uniform(1.5, 7)
            if g.random() < .5: d.line([co + up, ci + up], v=g.normal(-20, 35))
            if g.random() < .15: d.paint(np.array([co, co + up, ci + up, ci]), other=True)
            # rand van de mouw: donkere schaduw waar hij op of onder de romp ligt
            if g.random() < .8: d.line(curve([p["a" + k], p["ei" + k], p["ci" + k]]), v=g.uniform(-60, 5), blur=1)
    if under: arms(); d.paint(body)
    else: d.paint(body); arms()
    for k in "LR":
        if g.random() < .85: d.line(hole[k], v=g.normal(-22, 25), blur=.7)
        if under and k in sl and g.random() < .7: d.line(side(k), v=g.uniform(-70, 0), blur=1)
    if g.random() < .6: q = bot - (0, g.uniform(1.5, 8)); d.line(q, v=g.normal(-15, 25))
    if kind in ("round", "vee", "boat") and g.random() < .75: m = np.array([(neckL[0] + neckR[0]) / 2, neckL[1] - 2]); w = g.uniform(1, 3); q = m + (front - m) * (1 + w / np.maximum(4, np.linalg.norm(front - m, axis=1)))[:, None]; (d.paint(np.vstack([front, q[::-1]]), other=True) if g.random() < .3 else d.line(q, v=g.normal(-15, 30)))
    if kind in ("shirt", "polo"):
        for sg, q in ((-1, neckL), (1, neckR)): w = g.uniform(5, 9); C = np.array([q + (0, -1), p["nF"], (sg * g.uniform(3, 8), dep + g.uniform(1, 6)), q + (sg * w * .55, g.uniform(3, 7))]); d.paint(C, ang=g.uniform(-1, 1), dark=g.uniform(-.1, .1), other=g.random() < .1); d.line(np.vstack([C, C[:1]]), v=g.uniform(-60, -10))
    if kind == "lapel":
        for sg, q in ((-1, neckL), (1, neckR)): C = np.array([q + (0, -1), p["nF"], (sg * g.uniform(6, 12), dep * .45), (sg * g.uniform(9, 14), dep * .32), q + (sg * 3, 2)]); d.paint(C, ang=g.uniform(-.6, .6), dark=g.uniform(-.1, .1)); d.line(np.vstack([C, C[:1]]), v=g.uniform(-60, -10))
    if kind in ("shirt", "lapel", "hood") or g.random() < .15:
        y1 = p["hC"][1] * (1 if kind != "polo" else .35); x = p["nF"][0]; d.line([(x, dep), (x + g.normal(0, .8), y1)], v=g.uniform(-70, 30))
        if kind == "shirt":
            for y in np.arange(dep + 3, y1 - 2, g.uniform(6, 10)): d.paint(np.array([(x + .6, y - .5), (x + 1.6, y - .5), (x + 1.6, y + .5), (x + .6, y + .5)]), solid=g.uniform(0, 255) * np.ones(3), mask=False)
    if kind == "roll": d.paint(H, dark=g.uniform(-.05, .15)); d.line([H[0], (0, dep), H[3]], v=g.uniform(-70, -15)); d.line([(-n * .9, -roll / 2), (n * .9, -roll / 2)], v=g.uniform(-50, 0))
    if hood: d.paint(H, dark=g.uniform(-.05, .2)); d.line(front, v=-50); d.line(curve([(-hw * .5, -2), (0, -hh * .7), (hw * .5, -2)]), v=g.uniform(-70, 0), blur=1)
    if g.random() < .35 and len(patches):  # print op de borst
        y0, w, h = dep + g.uniform(2, 14), g.uniform(4, c * .8), g.uniform(3, 22); b = patches[g.integers(len(patches))]; q = np.array([(-w, y0), (w, y0), (w, y0 + h), (-w, y0 + h)]); keep = d.cloth; d.cloth = Cloth(g, patches); (d.paint(q, mask=False) if g.random() < .5 else [d.line([(-w, y), (w * g.uniform(.4, 1), y)], w=g.integers(1, 5), v=g.uniform(-120, 120), blur=.3) for y in np.arange(y0, y0 + h, g.uniform(3, 7))]); d.cloth = keep
    if g.random() < .35: sg = g.choice([-1, 1]); x, y = sg * c * .5, drop + ad * g.uniform(.6, 1); d.line(np.array([(x - 4.5, y), (x + 4.5, y), (x + 4.5, y + 11), (x, y + 12.5), (x - 4.5, y + 11), (x - 4.5, y)]), v=g.uniform(-50, 20))
    d.folds(body, g.integers(2, 26)); d.pt = p
    return d.finish("t")


def bottom(g, patches):
    d = Draw(g, patches); short = g.random() < .33; wa = g.uniform(15, 27); rise = g.uniform(17, 34); hip = wa * g.uniform(1.0, 1.32); L = g.uniform(3, 28) if short else g.uniform(48, 88); hy = rise * g.uniform(.72, .95)
    hemw = hip * g.uniform(.6, 1.1) if short else g.uniform(8, 24); kn = hip * g.uniform(.72, 1.0) if short else np.clip(hip * g.uniform(.5, .85), hemw * .62, None); close = g.random() < .4; al = np.radians(g.uniform(-3, 2) if close else g.uniform(1, 17)); p = {}
    if short and close: al = np.radians(g.uniform(0, 10))
    p["cr"] = np.array([g.normal(0, .8), rise]); p["wF"] = np.array([g.normal(0, .5), g.uniform(-.5, 3.5)])
    for k, sg in (("L", -1), ("R", 1)):
        a = al + g.normal(0, .025); u = np.array([sg * np.sin(a), np.cos(a)]); nn = np.array([sg * np.cos(a), -np.sin(a)]); b = g.normal(0, .05); u2 = np.array([sg * np.sin(a + b), np.cos(a + b)])
        p["w" + k] = np.array([sg * (wa + g.normal(0, .5)), g.normal(0, .6)]); p["hip" + k] = np.array([sg * (hip + g.normal(0, .5)), hy + g.normal(0, .8)])
        gap = g.uniform(0, .6) if close else 0; i0 = p["cr"] + nn * gap; K = i0 + u * L * .5; H = K + u2 * L * .5; p["ki" + k] = K; p["hi" + k] = H; p["ko" + k] = K + nn * kn; p["ho" + k] = H + np.array([sg * np.cos(a + b), -np.sin(a + b)]) * hemw + u2 * g.normal(0, .7)
        if short: p["ko" + k] = (p["hip" + k] + p["ho" + k]) / 2 + nn * g.uniform(-.5, 1.5)
    if g.random() < .07:  # pijp over elkaar
        k = g.choice(["L", "R"]); sh = (-1 if k == "R" else 1) * g.uniform(3, hemw * .8)
        for q in "ho hi".split(): p[q + k] = p[q + k] + (sh, 0)
        for q in "ko ki".split(): p[q + k] = p[q + k] + (sh * .5, 0)
    wb = np.array([0, g.uniform(-2.5, 1)]); back = curve([p["wL"], wb, p["wR"]]); front = curve([p["wL"], (p["wL"] + p["wF"]) / 2 + (0, .4), p["wF"], (p["wR"] + p["wF"]) / 2 + (0, .4), p["wR"]])
    leg = {}
    for k in "LR": o = curve([p["w" + k], p["hip" + k], p["ko" + k], p["ho" + k]]); m = (p["ho" + k] + p["hi" + k]) / 2 + (0, g.uniform(-1, 1.5)); leg[k] = np.vstack([[p["wF"]], (front[:21] if k == "L" else front[20:])[::(-1 if k == "L" else 1)][1:-1], o, curve([p["ho" + k], m, p["hi" + k]])[1:], curve([p["hi" + k], p["ki" + k], p["cr"]])[1:]])
    d.fit(np.vstack([back] + list(leg.values()))); d.paint(np.vstack([back, front[::-1]]), dark=g.uniform(.1, .55), other=g.random() < .3); order = ["L", "R"]; g.shuffle(order)
    for k in order: d.paint(leg[k], ang=(1 if k == "L" else -1) * al, dark=g.uniform(-.05, .1)); d.line(curve([p["cr"], p["ki" + k], p["hi" + k]]), v=g.uniform(-90, -5), blur=1)
    bw = g.uniform(2, 6); d.line(front + (0, bw), v=g.normal(-20, 30))
    if g.random() < .2: d.paint(np.vstack([front, (front + (0, bw))[::-1]]), other=True)
    d.line(curve([p["wF"], (p["wF"] + p["cr"]) / 2 + (g.normal(0, .6), 0), p["cr"]]), v=g.uniform(-70, 10), blur=.7)
    if g.random() < .7:
        for sg, k in ((-1, "L"), (1, "R")): a = p["w" + k] * .62 + p["wF"] * .38 + (0, bw); b = p["w" + k] * .3 + p["hip" + k] * .7; d.line(curve([a, (a + b) / 2 + (-sg * 1.5, 2), b]), v=g.uniform(-60, 40))
    if g.random() < .5:
        for k in "LR": u = (p["ko" + k] - p["ho" + k]); u = u / np.linalg.norm(u) * g.uniform(1, 5); d.line([p["ho" + k] + u, p["hi" + k] + u], v=g.normal(-15, 30))
    if g.random() < .3:
        for k in "LR": d.line(curve([(p["hip" + k] * .5 + p["cr"] * .5), (p["ko" + k] + p["ki" + k]) / 2, (p["ho" + k] + p["hi" + k]) / 2]), v=g.uniform(-40, 40), blur=g.uniform(.5, 3), w=g.integers(1, 6))
    d.folds(np.vstack(list(leg.values())), g.integers(2, 26)); d.pt = p
    return d.finish("b")


def skirt(g, patches):
    d = Draw(g, patches); wa = g.uniform(13, 26); L = g.uniform(22, 90); hem = wa * g.uniform(1.0, 2.5) if g.random() < .8 else wa * g.uniform(.85, 1.1); p = {}
    p["wL"], p["wR"] = np.array([-wa, g.normal(0, .7)]), np.array([wa, g.normal(0, .7)]); p["wF"] = np.array([g.normal(0, .5), g.uniform(-.5, 3)]); p["hL"], p["hR"] = np.array([-hem, L + g.normal(0, 1)]), np.array([hem, L + g.normal(0, 1)]); p["hC"] = np.array([g.normal(0, 1), L + g.choice([0, g.uniform(0, 4), g.uniform(3, 13)])])
    b = g.uniform(-.05, .3); sd = lambda k: curve([p["w" + k], p["w" + k] * .62 + p["h" + k] * .38 + ((1 if k == "R" else -1) * b * wa, 0), p["h" + k]]); back = curve([p["wL"], (0, g.uniform(-2, 1)), p["wR"]]); front = curve([p["wL"], p["wF"], p["wR"]]); m = lambda k: ((p["h" + k][0] + p["hC"][0]) / 2, p["h" + k][1] * .35 + p["hC"][1] * .65); bot = curve([p["hL"], m("L"), p["hC"], m("R"), p["hR"]])
    if g.random() < .3: bot = bot + np.stack([np.zeros(len(bot)), np.sin(np.linspace(0, g.uniform(20, 60), len(bot))) * g.uniform(.3, 1.4)], 1)
    body = np.vstack([front, sd("R")[1:], bot[::-1][1:], sd("L")[::-1][1:]]); d.fit(np.vstack([body, back])); d.paint(np.vstack([back, front[::-1]]), dark=g.uniform(.1, .5)); d.paint(body)
    if g.random() < .8: bw = g.uniform(1.5, 7); q = front + (0, bw); d.line(q, v=g.normal(-20, 30)); g.random() < .25 and d.paint(np.vstack([front, q[::-1]]), other=True)
    if g.random() < .4:
        for t in np.linspace(-.9, .9, g.integers(4, 18)): d.line([(t * wa, 3), (t * hem, L * .97)], v=g.normal(-20, 25), blur=1)
    if g.random() < .25:
        for t in g.uniform(.3, .85, g.integers(1, 4)): w = wa + (hem - wa) * t; d.line([(-w, L * t), (0, L * t + 1), (w, L * t)], v=g.normal(-30, 30))
    d.folds(body, g.integers(2, 20)); d.pt = p
    return d.finish("s")


def sample(g, patches):
    while True:
        k = g.random(); r = (top if k < .64 else bottom if k < .9 else skirt)(g, patches)
        if r is not None: return r
