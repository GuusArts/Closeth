"""Zelfstudie: het netwerk bekijkt elke echte foto acht keer (gespiegeld, gedraaid, lichter). Alleen punten waar alle keren hetzelfde uitkomt tellen als les."""
import sys, glob, numpy as np, torch, cv2, torch.nn.functional as F
from net import decode, Net; from garments import NAMES, TOP, BOTTOM, SKIRT; from evalreal import prep, tens, S
src, out = sys.argv[1], sys.argv[2]; torch.set_num_threads(4); n = Net(); n.load_state_dict(torch.load(src)); n.eval()
import csv; lab = {r["image"]: r["label"] for r in csv.DictReader(open(S + "/images.csv"))}
FAM = {"T-Shirt": 0, "Longsleeve": 0, "Shirt": 0, "Dress": 0, "Outwear": 0, "Polo": 0, "Undershirt": 0, "Blouse": 0, "Hoodie": 0, "Body": 0, "Blazer": 0, "Top": 0, "Pants": 1, "Shorts": 1, "Skirt": 2}
fs = [f for f in sorted(glob.glob(S + "/train/*.jpg")) if lab.get(f.split("/")[-1][:-4]) in FAM]; X, K = [], []
for f in fs:
    m = cv2.imread(f[:-3] + "png", 0)
    if (m > 127).mean() < .02: continue
    X.append(prep(cv2.imread(f), m)[0]); K.append(FAM[lab[f.split("/")[-1][:-4]]])
X = np.stack(X); K = np.array(K); T = tens(X); FL = {"L": "R", "R": "L"}; perm = [NAMES.index(q[:-1] + FL[q[-1]]) if q[-1] in FL else i for i, q in enumerate(NAMES)]; fam = np.array([0] * len(TOP) + [1] * len(BOTTOM) + [2] * len(SKIRT))
P, C, G = [], [], []
with torch.no_grad():
    for a, s, fl, br in [(0, 1, 0, 1), (0, 1, 1, 1), (.1, 1.06, 0, 1.15), (-.1, 1.06, 0, .85), (.1, 1.1, 1, .85), (-.1, 1.1, 1, 1.15), (.2, 1.12, 0, 1), (-.2, 1.12, 1, 1)]:
        x = T.flip(-1) if fl else T; R = torch.tensor([[np.cos(a) * s, -np.sin(a) * s], [np.sin(a) * s, np.cos(a) * s]], dtype=torch.float32); x = F.grid_sample(x, F.affine_grid(torch.cat([R, torch.zeros(2, 1)], 1)[None].expand(len(x), -1, -1), x.shape, align_corners=False), align_corners=False); x = torch.cat([x[:, :3] * br, x[:, 3:]], 1)
        p, c, g = [], [], []
        for i in range(0, len(x), 64): h, f, _ = n(x[i:i + 64]); u, v = decode(h); p.append(u); c.append(v); g.append(f)
        p, c = torch.cat(p), torch.cat(c); p = (torch.einsum("ij,nkj->nki", R, p * 2 - 1) + 1) / 2
        if fl: p, c = p[:, perm].clone(), c[:, perm]; p[..., 0] = 1 - p[..., 0]
        P.append(p.numpy()); C.append(c.numpy()); G.append(torch.cat(g).numpy())
P, C, G = np.stack(P), np.stack(C), np.stack(G).mean(0); M = np.median(P, 0); D = np.median(np.linalg.norm(P - M, axis=-1), 0); Y = np.where((D < .022)[..., None], M, np.nan).astype(np.float32)
guess = G[:, :3].argmax(1); print("soort goed:", (guess == K).mean()); bare = G[:, 3] < 0
for i in range(len(Y)):
    Y[i, fam != K[i]] = np.nan
    if K[i] == 0 and bare[i]: Y[i, [j for j, q in enumerate(NAMES) if q[:4] in ("t.co", "t.ci", "t.eo", "t.ei")]] = np.nan
    # tegenspraak: links rechts van rechts, of een zoom boven de oksel
    g = lambda q: Y[i, NAMES.index(q)]
    if K[i] == 0 and not (np.nan_to_num(g("t.aL")[0], nan=0) < np.nan_to_num(g("t.aR")[0], nan=1) and np.nan_to_num(g("t.aL")[1], nan=0) < np.nan_to_num(g("t.hL")[1], nan=1)): Y[i] = np.nan
have = (~np.isnan(Y[..., 0])).sum(1); need = np.array([14, 9, 5])[K] - np.where((K == 0) & bare, 5, 0); ok = (have >= need) & (guess == K); print("bruikbaar:", ok.sum(), "van", len(ok), "punten per foto", have[ok].mean())
np.save(out + "_x.npy", X[ok]); np.save(out + "_y.npy", Y[ok])
Z = 128; C_ = 24; idx = np.nonzero(ok)[0][::max(1, ok.sum() // 240)][:240]; W = np.full(((len(idx) + C_ - 1) // C_ * Z, C_ * Z, 3), 235, np.uint8)
for q, i in enumerate(idx):
    im = np.where(X[i][..., 3:] > 90, X[i][..., 2::-1], 235).astype(np.uint8).copy()
    for v in Y[i]:
        if not np.isnan(v[0]): cv2.circle(im, tuple(int(e * Z) for e in v), 2, (0, 0, 255), -1, cv2.LINE_AA)
    W[q // C_ * Z:(q // C_ + 1) * Z, q % C_ * Z:(q % C_ + 1) * Z] = im
cv2.imwrite("teach.png", W)
