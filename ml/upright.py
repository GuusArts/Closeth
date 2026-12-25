"""Leert zien welke kant van een kledingstuk boven is.

    python upright.py <datamap> <map met scissors.pt> [minuten]

Kleding die op zijn kant gefotografeerd is, hing eerst ook op zijn kant aan het rek. Dit kleine netwerk (24.000 gewichten) kijkt naar
het uitgeknipte stuk en kiest uit vier standen; _shared/cnn/upright.ts draait de foto daarna rechtop.

De voorbeelden zijn stukken die al recht liggen: tweedehandskleding en productfoto's zonder achtergrond, en telefoonfoto's
die we eerst zelf uitknippen. Tijdens het oefenen krijgt elk stuk een willekeurige stand. Een paar oefenfoto's liggen zelf
scheef; wat het netwerk halverwege al zeker anders ziet, doet niet meer mee.
"""
import base64, json, pathlib, sys, time

import cv2
import numpy as np
import torch
import torch.nn.functional as F

import labels as L
from distill import Scissors
from export import Packer
from train import SIZE

OUT = pathlib.Path(__file__).parent.parent / "supabase/functions/_shared/cnn/upright_weights.ts"
N, STORE = 64, 72  # zo groot kijkt het netwerk, en zo groot bewaren we de voorbeelden
PHONE = 2  # bron van de telefoonfoto's, zie prepare.py


def block(a, b, s, g=1):
    k = 3 if s > 1 or g > 1 else 1
    return torch.nn.Sequential(torch.nn.Conv2d(a, b, k, s, k // 2, groups=g, bias=False), torch.nn.BatchNorm2d(b), torch.nn.Hardswish())


class Upright(torch.nn.Module):
    def __init__(self, W=(16, 32, 48, 64, 64)):
        super().__init__()
        a, b, c, d, e = W
        self.f = torch.nn.Sequential(block(4, a, 2), block(a, a, 1, a), block(a, b, 1), block(b, b, 2, b), block(b, c, 1), block(c, c, 1, c), block(c, c, 1),
                                     block(c, c, 2, c), block(c, d, 1), block(d, d, 1, d), block(d, d, 1), block(d, d, 2, d), block(d, e, 1))
        self.o = torch.nn.Conv2d(e, 4, 4)

    def forward(self, x):
        """Per beeld vier scores: zoveel kwartslagen tegen de klok in is het gedraaid."""
        return self.o(self.f(x))[:, :, 0, 0]


def four(net, x):
    """Vier keer kijken, elke keer een slag verder, en het gemiddelde nemen."""
    z = net(torch.cat([torch.rot90(x, k, (2, 3)) for k in range(4)])).view(4, len(x), 4)
    return sum(z[k].roll(-k, 1) for k in range(4)) / 4


def crop(img, mask):
    """Het grootste vlak, passend in een vierkant: kleur en doorzichtigheid."""
    c, lab, st, _ = cv2.connectedComponentsWithStats((mask > 127).astype(np.uint8))
    if c < 2: return None
    b = 1 + st[1:, 4].argmax()
    if not 900 < st[b, 4] < 0.9 * SIZE * SIZE: return None
    mask = mask * (lab == b); x, y, w, h = st[b, :4]; s = max(w, h) * 1.08; k = s / STORE; q = max(1, round(k))
    A = np.float32([[1 / k, 0, -(x + w / 2 - s / 2) / k], [0, 1 / k, -(y + h / 2 - s / 2) / k]])
    return np.dstack([cv2.warpAffine(cv2.blur(img, (q, q)), A, (STORE, STORE)), cv2.warpAffine(cv2.blur(mask, (q, q)), A, (STORE, STORE))])


def examples(root, run):
    m = np.load(f"{root}/meta.npz"); n = len(m["split"]); cat = np.array([L.CATEGORY_OF[t] for t in L.TYPES[:m["allowed"].shape[1]]])
    hangs = np.array([set(cat[a]) <= {"top", "dress", "outerwear", "bottom"} for a in m["allowed"]])
    img, msk = np.memmap(f"{root}/img.bin", np.uint8, "r", shape=(n, SIZE, SIZE, 3)), np.memmap(f"{root}/mask.bin", np.uint8, "r", shape=(n, SIZE, SIZE))
    net = Scissors(); net.load_state_dict(torch.load(f"{run}/scissors.pt")); net.eval()
    X, src, split = [], [], []
    for i in np.array_split(np.where(hangs & (m["source"] < 3) & (m["source"] != 1))[0], 1500):
        photo, inside = np.array(img[i]), np.array(msk[i]); phone = m["source"][i] == PHONE
        if phone.any():
            x = torch.from_numpy(photo[phone]).permute(0, 3, 1, 2).float() / 255
            with torch.inference_mode(): z = F.interpolate(net(F.interpolate(x, size=(320, 320), mode="bilinear")), size=(SIZE, SIZE), mode="bilinear").sigmoid()[:, 0].numpy()
            inside[phone] = z * 255 * (inside[phone] > 0)
        for a, k, j in zip(photo, inside, i):
            c = crop(a, k)
            if c is not None: X.append(c); src.append(m["source"][j]); split.append(m["split"][j])
    # Productfoto's op een effen witte achtergrond (Marqo/polyvore, zie prepare_outfits.py).
    d = json.load(open(f"{root}/pv.json")); kind = np.array(d["category"]); pv = np.memmap(f"{root}/pv_img.bin", np.uint8, "r").reshape(len(kind), SIZE, SIZE, 3)
    names = ["Sweaters", "Jackets", "Coats", "Tops", "T-Shirts", "Blouses", "Day Dresses", "Cocktail Dresses", "Tank Tops", "Cardigans", "Sweatshirts", "Hoodies", "Blazers", "Vests",
             "Pants", "Skinny Jeans", "Jeans", "Shorts", "Leggings", "Knee Length Skirts", "Mini Skirts", "Long Skirts", "Capri & Cropped Pants", "Boyfriend Jeans"]
    rng = np.random.default_rng(2)
    for j in np.concatenate([rng.permutation(np.where(kind == k)[0])[:900] for k in names]):
        a = np.array(pv[j]); f = np.zeros((SIZE + 2, SIZE + 2), np.uint8); e = SIZE - 1
        if min(a[y, x].min() for x in (0, e) for y in (0, e)) < 200: continue
        for p in ((0, 0), (e, 0), (0, e), (e, e)): cv2.floodFill(a.copy(), f, p, 0, (4,) * 3, (4,) * 3, 4 | cv2.FLOODFILL_MASK_ONLY | (255 << 8))
        c = crop(a, 255 - f[1:-1, 1:-1])
        if c is not None: X.append(c); src.append(3); split.append(2 if len(X) % 20 == 0 else 0)
    return torch.from_numpy(np.stack(X)).permute(0, 3, 1, 2), np.array(src), np.array(split)


def plain(x):
    x = x.float() / 255
    return torch.cat([(x[:, :3] - .5) * x[:, 3:], x[:, 3:]], 1)


def shake(x, g):
    """Iets schever, groter, smaller of gespiegeld, en in een andere kleur."""
    n = len(x); r = lambda a, b: torch.rand(n, generator=g) * (b - a) + a
    a, z, flip, sx = torch.randn(n, generator=g) * .2, r(.88, 1.2), torch.where(torch.rand(n, generator=g) < .5, -1., 1.), r(.8, 1.25)
    T = torch.stack([torch.stack([a.cos() * z * flip * sx, -a.sin() * z * sx, r(-.06, .06)], 1), torch.stack([a.sin() * z * flip / sx, a.cos() * z / sx, r(-.06, .06)], 1)], 1)
    y = F.grid_sample(x, F.affine_grid(T, (n, 4, N, N), align_corners=False), align_corners=False, padding_mode="zeros")
    v = lambda a, b: r(a, b).view(-1, 1, 1, 1); c = y[:, :3] * v(.6, 1.4) + v(-.2, .2) * y[:, 3:]
    c = c * (1 + torch.randn(n, 3, 1, 1, generator=g) * .15); grey = (torch.rand(n, generator=g) < .25).view(-1, 1, 1, 1)
    return torch.cat([torch.where(grey, c.mean(1, True).expand(-1, 3, -1, -1), c), y[:, 3:]], 1)


def export(net):
    p, layers = Packer(), []
    for m in net.f:
        c, bn = m[0], m[1]; f = bn.weight / torch.sqrt(bn.running_var + bn.eps)
        layers.append({"in": c.in_channels, "out": c.out_channels, "k": c.kernel_size[0], "s": c.stride[0], "dw": c.groups > 1, "act": "hs",
                       "w": p.weight(c.weight * f.view(-1, 1, 1, 1)), "b": p.floats((bn.bias - bn.running_mean * f).detach())})
    w = net.o.weight.flatten(1)
    layers.append({"in": w.shape[1], "out": 4, "k": 1, "s": 1, "dw": False, "act": "", "w": p.weight(w), "b": p.floats(net.o.bias.detach())})
    text = lambda a: base64.b64encode(np.concatenate(a).tobytes()).decode()
    OUT.write_text("// Gemaakt door ml/upright.py; niet met de hand aanpassen.\nimport type { Conv } from \"./net.ts\";\n\n"
                   f"export const UPRIGHT_LAYERS: Conv[] = {json.dumps(layers)};\nexport const UPRIGHT_INT8 = \"{text(p.q)}\";\nexport const UPRIGHT_FLOATS = \"{text(p.f)}\";\n")


def main(root, run, minutes=6.0):
    X, src, split = examples(root, run); g = torch.Generator().manual_seed(1); rng = np.random.default_rng(3); torch.manual_seed(0); net = Upright()
    train = {b: np.where((src == b) & (split == 0))[0] for b in (0, PHONE, 3)}; good = dict(train); test = {b: np.where((src == b) & (split == 2))[0][:1500] for b in train}
    share = {0: 80, PHONE: 112, 3: 64}; opt = torch.optim.AdamW(net.parameters(), 2e-3, weight_decay=.02); start, step = time.time(), 0

    def chance(i):
        net.eval()
        with torch.inference_mode(): p = torch.cat([four(net, F.interpolate(plain(X[q]), size=(N, N), mode="area")) for q in np.array_split(i, max(1, len(i) // 256))]).softmax(1).numpy()
        net.train(); return p

    while (done := (time.time() - start) / 60 / minutes) < 1:
        for q in opt.param_groups: q["lr"] = 2e-3 * min(1, step / 200) * (.5 + .5 * np.cos(np.pi * done)) + 1e-5
        i = np.concatenate([rng.choice(good[b], share[b]) for b in share]); k = torch.randint(0, 4, (len(i),), generator=g)
        x = torch.stack([torch.rot90(a, int(q), (1, 2)) for a, q in zip(shake(plain(X[i]), g), k)])
        loss = F.cross_entropy(net(x), k, label_smoothing=.03); opt.zero_grad(); loss.backward(); opt.step(); step += 1
        if step % 400 == 0:
            if done > .3: good = {b: train[b][chance(train[b])[:, 0] > .12] for b in train}
            print(step, f"{loss.item():.3f}", {b: f"{100 * (chance(test[b]).argmax(1) == 0).mean():.1f}%" for b in test}, flush=True)
    torch.save(net.state_dict(), f"{run}/upright.pt"); export(net.eval())
    for b in test:
        p = chance(test[b]); turned = p.argmax(1) != 0
        print(["tweedehands", "", "telefoon", "product"][b], *(f"| grens {q}: ten onrechte gedraaid {100 * (turned & (p.max(1) > q)).mean():.2f}%, hersteld {100 * (~turned & (p.max(1) > q)).mean():.1f}%" for q in (.6, .8, .9)))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], *map(float, sys.argv[3:4]))
