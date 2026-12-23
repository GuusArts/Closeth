import sys, time, math, numpy as np, torch, torch.nn.functional as F, cv2
from net import *; from garments import NAMES, TOP, BOTTOM, SKIRT; from evalreal import score
out, steps, bs, lr = sys.argv[1], int(sys.argv[2]), 64, float(sys.argv[3]); init = sys.argv[4] if len(sys.argv) > 4 else None; real = sys.argv[5] if len(sys.argv) > 5 else None
torch.set_num_threads(4); torch.manual_seed(0); X = np.load("syn_x.npy", mmap_mode="r"); Z = np.load("syn_z.npy", mmap_mode="r"); Y = np.load("syn_y.npy"); N = len(X); g = np.random.default_rng(0)
FL = {"L": "R", "R": "L"}; perm = [NAMES.index(n[:-1] + FL[n[-1]] if n[-1] in FL and n not in () else n) for n in NAMES]; fam = torch.tensor([0] * len(TOP) + [1] * len(BOTTOM) + [2] * len(SKIRT))
net = Net().to(memory_format=torch.channels_last); print(sum(p.numel() for p in net.parameters()), "getallen")
if init: net.load_state_dict(torch.load(init))
ema = {k: v.clone() for k, v in net.state_dict().items()}; opt = torch.optim.AdamW(net.parameters(), lr, weight_decay=.01)
yy, xx = torch.meshgrid(torch.arange(64) + .5, torch.arange(64) + .5, indexing="ij")
RX, RY = (np.load(real + "_x.npy"), np.load(real + "_y.npy")) if real else (None, None)
def warp(x, y):
    """Echte foto's zijn er weinig: draai, schaal en schuif ze een beetje."""
    n = len(x); a = torch.randn(n) * .14; s = 1 + torch.rand(n) * .16; r = torch.stack([torch.stack([a.cos() * s, -a.sin() * s], 1), torch.stack([a.sin() * s, a.cos() * s], 1)], 1); t = torch.randn(n, 2) * .03; th = torch.cat([r, t[..., None]], 2)
    x = F.grid_sample(x, F.affine_grid(th, x.shape, align_corners=False), align_corners=False); q = (y * 2 - 1) - t[:, None]; return x, (torch.einsum("nij,nkj->nki", torch.linalg.inv(r), q) + 1) / 2
def batch():
    i = np.sort(g.integers(0, N, bs)); x = torch.from_numpy(X[i]).permute(0, 3, 1, 2).float() / 255; y = torch.from_numpy(Y[i]); z0 = torch.from_numpy(Z[i]).float() / 80; w0 = torch.ones(len(x))
    if real: j = g.integers(0, len(RX), 20); a, b = warp(torch.from_numpy(RX[j]).permute(0, 3, 1, 2).float() / 255, torch.from_numpy(RY[j])); x, y, z0, w0 = torch.cat([x[:44], a]), torch.cat([y[:44], b]), torch.cat([z0[:44], torch.zeros(len(a), 128, 128)]), torch.cat([w0[:44], torch.zeros(len(a))])
    f = torch.rand(len(x)) < .5; x[f] = x[f].flip(-1); z = y[f][:, perm]; z[..., 0] = 1 - z[..., 0]; y[f] = z; z0[f] = z0[f].flip(-1)
    c, m = x[:, :3], x[:, 3:]; c = c * (1 + .25 * torch.randn(len(x), 1, 1, 1)) * (1 + .07 * torch.randn(len(x), 3, 1, 1)) + .08 * torch.randn(len(x), 1, 1, 1); gr = (torch.rand(len(x), 1, 1, 1) < .12).float(); c = c * (1 - gr) + c.mean(1, True) * gr; iv = (torch.rand(len(x), 1, 1, 1) < .1).float(); c = c * (1 - iv) + (1 - c) * iv
    return torch.cat([(c.clamp(0, 1) - .5) * (m > .3), m], 1).contiguous(memory_format=torch.channels_last), y, z0, w0
t0 = time.time(); run = 0
for st in range(1, steps + 1):
    for q in opt.param_groups: q["lr"] = lr * min(1, st / 300) * (.5 + .5 * math.cos(math.pi * st / steps)) + 1e-6
    x, y, z, wz = batch()
    with torch.autocast('cpu', torch.bfloat16): h, f, sh = net(x)
    M = (x[:, 3] > .5).float(); Ls = (((sh - z).abs() * M).sum((1, 2)) / M.sum((1, 2)).clamp_min(1) * wz).sum() / wz.sum(); ok = ~torch.isnan(y[..., 0]) & (y > 0).all(-1) & (y < 1).all(-1); t = torch.nan_to_num(y) * 64
    d = torch.exp(-((xx - t[..., :1, None]) ** 2 + (yy - t[..., 1:, None]) ** 2) / (2 * 1.1 ** 2)); d = d / d.sum((2, 3), True).clamp_min(1e-6); L = -(d * h.flatten(2).log_softmax(-1).view_as(h)).sum((2, 3)); p = h.flatten(2).softmax(-1).view_as(h); ex = torch.stack([(p * xx).sum((2, 3)), (p * yy).sum((2, 3))], -1); L = L + .12 * (ex - t).abs().sum(-1)
    has = ~torch.isnan(y[..., 0]); cl = torch.stack([has[:, fam == k].any(1) for k in range(3)], 1).float().argmax(1); loss = 6 * Ls + (L * ok).sum() / ok.sum() + .1 * F.cross_entropy(f[:, :3], cl) + (.1 * F.binary_cross_entropy_with_logits(f[cl == 0, 3], has[cl == 0][:, NAMES.index('t.coL')].float()) if (cl == 0).any() else 0)
    opt.zero_grad(); loss.backward(); torch.nn.utils.clip_grad_norm_(net.parameters(), 5); opt.step(); run = loss.item() if st == 1 else run * .98 + loss.item() * .02; rs = Ls.item() if st == 1 else rs * .98 + Ls.item() * .02
    with torch.no_grad():
        k = min(.998, st / (st + 20))
        for n, v in net.state_dict().items(): ema[n].mul_(k).add_(v, alpha=1 - k) if v.is_floating_point() else ema[n].copy_(v)
    if st % 200 == 0 or st == steps:
        torch.save(ema, out); e = Net(); e.load_state_dict(ema); e.eval(); print(st, f"verlies {run:.3f} schaduw {rs:.3f}", "echt:", score(e), f"{(time.time() - t0) / st:.2f} s/stap", flush=True)
