"""Eén netwerk, twee taken: waar zitten de herkenningspunten, en waar valt licht en schaduw?
Beeld (kleur + masker, 128 x 128) → per punt een warmtekaart van 64 x 64, plus een schaduwkaart van 128 x 128."""
import torch, torch.nn as nn, torch.nn.functional as F
from garments import NAMES

class CB(nn.Sequential):
    def __init__(s, i, o, k=1, st=1, g=1, act=True): super().__init__(nn.Conv2d(i, o, k, st, k // 2, groups=g, bias=False), nn.BatchNorm2d(o), *([nn.ReLU(True)] if act else []))
class Block(nn.Module):
    def __init__(s, c): super().__init__(); s.a, s.b = CB(c, c, 3), CB(c, c, 3, act=False)
    def forward(s, x): return F.relu(x + s.b(s.a(x)))
class Net(nn.Module):
    def __init__(s, w=(20, 40, 72, 112), d=(1, 2, 2, 2)):
        super().__init__(); a, b, c, e = w; many = lambda c, n: nn.Sequential(*[Block(c) for _ in range(n)])
        s.stem, s.e1, s.d1, s.e2, s.d2, s.e3, s.d3, s.e4 = CB(4, a, 3, 2), many(a, d[0]), CB(a, b, 3, 2), many(b, d[1]), CB(b, c, 3, 2), many(c, d[2]), CB(c, e, 3, 2), many(e, d[3])
        s.glob, s.fam = nn.Linear(e, e), nn.Linear(e, 4)  # soort (bovenstuk, broek, rok) en: heeft mouwen
        s.u3, s.m3, s.u2, s.k2, s.m2, s.u1, s.k1, s.m1 = CB(e, c), Block(c), CB(c, 48), CB(b, 48), Block(48), CB(48, 28), CB(a, 28), Block(28); s.out = nn.Conv2d(28, len(NAMES) + 4, 1)
    def forward(s, x):
        A = s.e1(s.stem(x)); B = s.e2(s.d1(A)); C = s.e3(s.d2(B)); E = s.e4(s.d3(C)); g = E.mean((2, 3)); E = E + F.relu(s.glob(g))[..., None, None]; up = lambda v: F.interpolate(v, scale_factor=2, mode="nearest")
        y = s.m3(up(s.u3(E)) + C); y = s.m2(up(s.u2(y)) + s.k2(B)); y = s.out(s.m1(up(s.u1(y)) + s.k1(A))).float(); return y[:, :-4], s.fam(g).float(), F.pixel_shuffle(y[:, -4:], 2)[:, 0]

def decode(h, r=3):
    """Hoogste punt, en daaromheen het zwaartepunt; geeft x, y in 0..1 en de zekerheid."""
    n, k, H, W = h.shape; p = h.flatten(2).softmax(-1); c, i = p.max(-1); iy, ix = i // W, i % W; p = p.view(n, k, H, W); yy, xx = torch.arange(H)[None, None, :, None], torch.arange(W)[None, None, None]
    q = p * ((yy - iy[..., None, None]).abs() <= r) * ((xx - ix[..., None, None]).abs() <= r); m = q.sum((2, 3)); return torch.stack([(q * xx).sum((2, 3)) / m + .5, (q * yy).sum((2, 3)) / m + .5], -1) / W, m
