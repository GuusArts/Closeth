"""Eerlijke toets: met het oog aangewezen punten op testfoto's die nooit in de training zitten."""
import os, sys, numpy as np, torch, cv2
from net import decode, Net; from garments import NAMES, AT; from hand import HAND
S = os.environ["CLOSETH_DATA"]; IDS = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "testids.txt")).read().split()
def prep(bgr, m, pad=1.07):
    ys, xs = np.nonzero(m > 127); lo, hi = np.array([xs.min(), ys.min()], float), np.array([xs.max() + 1, ys.max() + 1], float); side = max(hi - lo) * pad; o = (lo + hi) / 2 - side / 2; k = side / 128; n = max(1, round(k))
    a = np.float32([[1 / k, 0, -o[0] / k], [0, 1 / k, -o[1] / k]]); im = cv2.blur(bgr, (n, n)) if n > 1 else bgr; mm = cv2.blur(m, (n, n)) if n > 1 else m
    I = cv2.warpAffine(im, a, (128, 128)); A = cv2.warpAffine(mm, a, (128, 128)); return np.dstack([I[..., ::-1] * (A > 76)[..., None], A]).astype(np.uint8), o, side
def tens(x): x = torch.from_numpy(x).permute(0, 3, 1, 2).float() / 255; return torch.cat([(x[:, :3] - .5) * (x[:, 3:] > .3), x[:, 3:]], 1)
_c = {}
def data():
    if not _c:
        X, Y = [], []
        for k, (f, P) in HAND.items():
            a, m = cv2.imread(f"{S}/test/{IDS[k]}.jpg"), cv2.imread(f"{S}/test/{IDS[k]}.png", 0); b = cv2.boundingRect((m > 128).astype(np.uint8)); q = max(b[2], b[3]) * 1.06; c = np.array([b[0] + b[2] / 2, b[1] + b[3] / 2]); x, o, side = prep(a, m); y = np.full((len(NAMES), 2), np.nan, np.float32)
            for n, p in P.items(): y[AT[f"{f}.{n}"]] = (np.array(p) * q + c - q / 2 - o) / side
            X.append(x); Y.append(y)
        _c["x"], _c["y"] = np.stack(X), np.stack(Y)
    return _c["x"], _c["y"]
def score(net, detail=False):
    X, Y = data()
    with torch.no_grad(): h, f, _ = net(tens(X)); p, c = decode(h)
    e = np.linalg.norm(p.numpy() - Y, axis=-1); ok = ~np.isnan(e)
    if detail:
        for i, k in enumerate(HAND): print(k, HAND[k][0], {NAMES[j][2:]: round(100 * float(e[i, j]), 1) for j in np.nonzero(ok[i])[0] if e[i, j] > .05})
        print({n[2:]: round(100 * float(np.nanmean(e[:, j])), 1) for j, n in enumerate(NAMES) if ok[:, j].any()})
    return f"midden {100 * np.nanmedian(e):.1f}% gemiddeld {100 * np.nanmean(e):.1f}% binnen5% {100 * np.mean(e[ok] < .05):.0f}%"
if __name__ == "__main__": n = Net(); n.load_state_dict(torch.load(sys.argv[1])); n.eval(); print(score(n, True))
