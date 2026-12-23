"""Leert het uitknippen van een veel groter model, op hogere scherpte.

    python teacher_masks.py <birefnet_lite.onnx> <map van clothing-dataset> <maskers>
    python worn_masks.py <map> <gedragen>          # kleding aan een model, zoals bij webwinkels
    python distill.py <maskers>[,<gedragen>] <datamap> <map met model.pt en cutout.pt> [minuten] [threads] [verder]

Met "verder" begint het bij <map>/scissors.pt in plaats van bij de herkenner.
Meer mappen tellen even zwaar mee, hoeveel foto's er ook in zitten, en worden apart getoetst.

Begint met de lagen van de herkenner en het eerste uitknipdeel, maar kijkt op 320 in
plaats van 192 en stelt alle lagen bij. De herkenner zelf verandert niet: dit wordt een
apart netwerk, <map>/scissors.pt en ../supabase/functions/_shared/cnn/scissors_weights.ts.
"""
import base64, json, pathlib, sys, time

import numpy as np
import torch
import torch.nn.functional as F
from PIL import Image

import train as T
from train_cutout import Cutout, look

INPUT, KEEP = 320, 400  # KEEP: zo groot bewaren we de oefenfoto's in het geheugen


class Scissors(torch.nn.Module):
    def __init__(self, run=None):
        super().__init__()
        base, self.cut = T.ClothingNet(False), Cutout()
        if run:
            base.load_state_dict(torch.load(f"{run}/model.pt")); self.cut.load_state_dict(torch.load(f"{run}/cutout.pt"))
        self.features = base.features

    def forward(self, x):
        return self.cut(look(self, (x - T.MEAN) / T.STD))  # 160 x 160


def photos(folder):
    names = sorted(p.stem for p in pathlib.Path(folder).glob("*.jpg"))  # de jpg wordt als laatste bewaard
    out = np.empty((len(names), 4, KEEP, KEEP), np.uint8)
    for i, n in enumerate(names):
        out[i, :3] = np.asarray(Image.open(f"{folder}/{n}.jpg").convert("RGB").resize((KEEP, KEEP), Image.BICUBIC)).transpose(2, 0, 1)
        out[i, 3] = np.asarray(Image.open(f"{folder}/{n}.png").convert("L").resize((KEEP, KEEP), Image.BILINEAR))
    return names, torch.from_numpy(out)


def shake(b, g):
    """Andere stand, uitsnede, belichting en kleur; masker gaat mee."""
    n = len(b); r = lambda lo, hi: torch.rand(n, generator=g) * (hi - lo) + lo
    ang, zoom, flip = r(-.4, .4), r(.65, 1.2), torch.where(torch.rand(n, generator=g) < .5, -1., 1.)
    ang = ang + torch.where(torch.rand(n, generator=g) < .15, np.pi / 2, 0.)
    theta = torch.stack([torch.stack([ang.cos() * zoom * flip, -ang.sin() * zoom, r(-.15, .15)], 1),
                         torch.stack([ang.sin() * zoom * flip, ang.cos() * zoom, r(-.15, .15)], 1)], 1)
    y = F.grid_sample(b, F.affine_grid(theta, (n, 4, INPUT, INPUT), align_corners=False), align_corners=False, padding_mode="border")
    v = lambda lo, hi: r(lo, hi).view(-1, 1, 1, 1)
    x = y[:, :3] * (1 + torch.randn(n, 3, 1, 1, generator=g) * .06)
    x = (x - .5) * v(.7, 1.25) + .5 + v(-.13, .13)
    if torch.rand(1, generator=g) < .3: x = F.avg_pool2d(x, 3, 1, 1)
    return (x + torch.randn(x.shape, generator=g) * .012).clamp(0, 1), y[:, 3:]


def swap(b, g):
    """Knip een stuk uit en leg het op de foto van iemand anders, over het stuk dat daar ligt heen als dat kan."""
    other = b[torch.randperm(len(b), generator=g)]
    m = b[:, 3:]
    covered = (other[:, 3:] * (1 - m)).mean((1, 2, 3)) < .02  # niets van het andere stuk te zien
    out = torch.cat([b[:, :3] * m + other[:, :3] * (1 - m), m], 1)
    return torch.where(covered.view(-1, 1, 1, 1), out, b)


def measure(z, y):
    p, t = z > 0, y > .5
    return ((p & t).sum((1, 2, 3)) / (p | t).sum((1, 2, 3)).clamp(min=1)).tolist()


def export(net, out):
    from export import build
    holder = T.ClothingNet(False); holder.features = net.features
    layers, decoder, q, f = build(holder.eval(), net.cut)
    stop = next(i for i, l in enumerate(layers) if l["op"] == "pool")
    # Het deel dat het soort kleding benoemt is hier niet nodig; dat stond achteraan.
    last = max(l["w"][0] + l["w"][1] for l in [*decoder["side"], *sum(decoder["mix"], []), decoder["last"]])
    lastf = decoder["last"]["b"] + 1
    spec = {"input": INPUT, "layers": layers[:stop], "decoder": decoder}
    out.write_text("// Gegenereerd door ml/distill.py. Niet met de hand aanpassen.\n"
                   f"export const SCISSORS_SPEC = {json.dumps(json.dumps(spec))};\n"
                   f"export const SCISSORS_INT8 = \"{base64.b64encode(q[:last].tobytes()).decode()}\";\n"
                   f"export const SCISSORS_FLOATS = \"{base64.b64encode(f[:lastf].tobytes()).decode()}\";\n")


if __name__ == "__main__":
    more = "verder" in sys.argv
    sys.argv = [a for a in sys.argv if a != "verder"]
    masks, root, run = sys.argv[1].split(","), *sys.argv[2:4]
    minutes = float(sys.argv[4]) if len(sys.argv) > 4 else 40
    torch.set_num_threads(int(sys.argv[5]) if len(sys.argv) > 5 else 4)
    torch.manual_seed(4); np.random.seed(4); g = torch.Generator().manual_seed(4)
    sets = [photos(f"{m}/train")[1] for m in masks]; tests = [photos(f"{m}/test")[1] for m in masks]
    real = sets[0]  # de ondergronden komen van de echte foto's, niet uit de studio
    data = T.Data(root); m = data.meta
    loose = np.where((m["split"] == 0) & (m["source"] == 0))[0]  # stukken met een exact masker, voor de variatie
    net = Scissors(run).to(memory_format=torch.channels_last)
    if more: net.load_state_dict(torch.load(f"{run}/scissors.pt"))

    def garments(n):
        """Losse stukken op de ondergrond van echte foto's, op plekken waar geen kleding ligt."""
        x, a, _ = data.load(np.sort(np.random.choice(loose, n, replace=False)))
        b = F.interpolate(torch.cat([x, a], 1), size=(KEEP, KEEP), mode="bilinear", align_corners=False)
        bg = real[torch.randint(len(real), (n,), generator=g)].float() / 255
        # Hoek zonder kleding, spiegelend herhaald tot een volle ondergrond.
        size = KEEP // 4; full = []
        for k in range(n):
            spots = [(y0, x0) for y0 in range(0, KEEP - size + 1, size // 2) for x0 in range(0, KEEP - size + 1, size // 2)]
            free = [s for s in spots if bg[k, 3, s[0]:s[0] + size, s[1]:s[1] + size].max() < .1 and bg[k, :3, s[0]:s[0] + size, s[1]:s[1] + size].std((1, 2)).sum() > .02]
            if not free: full.append(bg[k, :3].mean((1, 2)).view(3, 1, 1).expand(3, KEEP, KEEP)); continue
            y0, x0 = free[np.random.randint(len(free))]
            p = bg[k:k + 1, :3, y0:y0 + size, x0:x0 + size]
            for _ in range(np.random.randint(1, 3)): p = torch.cat([p, p.flip(3)], 3); p = torch.cat([p, p.flip(2)], 2)
            full.append(F.interpolate(p, size=(KEEP, KEEP), mode="bilinear", align_corners=False)[0])
        bg = torch.stack(full)
        soft = F.avg_pool2d(b[:, 3:], 3, 1, 1)
        shade = 1 - .35 * F.avg_pool2d(F.pad(b[:, 3:], (0, 6, 0, 6))[:, :, 6:, 6:], 9, 1, 4)  # zachte slagschaduw
        return torch.cat([b[:, :3] * soft + bg * shade * (1 - soft), soft], 1)

    @torch.no_grad()
    def score(model):
        model.eval(); told = []
        for test in tests:
            iou = []
            for i in range(0, len(test), 10):
                b = F.interpolate(test[i:i + 10].float() / 255, size=(INPUT, INPUT), mode="area")
                iou += measure(model(b[:, :3]), F.avg_pool2d(b[:, 3:], 2))
            told.append(f"overlap {np.mean(iou):.1%}, slechtste tiende {np.sort(iou)[:max(1, len(iou) // 10)].mean():.1%}, onder 90%: {np.mean(np.array(iou) < .9):.0%}")
        return " | ".join(told)

    print([len(s) for s in sets], "oefenfoto's,", [len(t) for t in tests], "testfoto's. Vooraf:", score(net), flush=True)
    freeze = lambda: [b.eval() for b in net.features.modules() if isinstance(b, torch.nn.BatchNorm2d)]
    calm = .4 if more else 1  # wie al kan knippen, hoeft alleen bij te leren
    groups = [{"params": net.features.parameters(), "top": 6e-4 * calm}, {"params": net.cut.parameters(), "top": 3e-3 * calm}]
    opt = torch.optim.AdamW(groups, 1e-3, weight_decay=1e-4)
    t0, n, total, tell, run_loss = time.time(), 0, minutes * 60, 0, []
    while (used := time.time() - t0) < total:
        for p in opt.param_groups: p["lr"] = p["top"] * min(1, (n + 1) / 60) * (.5 + .5 * np.cos(np.pi * used / total)) + 1e-6
        pick = [sets[(n + k) % len(sets)] for k in range(8 if len(sets) > 1 else 7)]
        b = torch.stack([s[torch.randint(len(s), (1,), generator=g)[0]] for s in pick]).float() / 255
        if n % 3 == 0: b = swap(b, g)
        x, a = shake(torch.cat([b, garments(2 if len(sets) > 1 else 3)]), g)
        net.train(); freeze()
        z, y = net(x.to(memory_format=torch.channels_last)), F.avg_pool2d(a, 2)
        rim = (F.max_pool2d(y, 7, 1, 3) - -F.max_pool2d(-y, 7, 1, 3)).clamp(0, 1)  # de rand telt zwaarder
        p = z.sigmoid(); dice = 1 - (2 * (p * y).sum((1, 2, 3)) + 1) / (p.sum((1, 2, 3)) + y.sum((1, 2, 3)) + 1)
        loss = (F.binary_cross_entropy_with_logits(z, y, reduction="none") * (1 + 3 * rim)).mean() + dice.mean()
        opt.zero_grad(); loss.backward(); opt.step(); n += 1; run_loss.append(loss.item())
        if used - tell > 240:
            tell = used; print(f"stap {n}, {used / 60:.0f} min, verlies {np.mean(run_loss):.3f}, {score(net)}", flush=True); run_loss = []
            torch.save(net.state_dict(), f"{run}/scissors.pt")
            for k, m in enumerate(masks):  # de leermeesters mogen intussen doorlopen
                if len(list(pathlib.Path(f"{m}/train").glob("*.jpg"))) > len(sets[k]) + 50:
                    sets[k] = photos(f"{m}/train")[1]; print(m, "nu", len(sets[k]), "oefenfoto's", flush=True)
    print("KLAAR:", score(net), flush=True)
    torch.save(net.state_dict(), f"{run}/scissors.pt")
    export(net, pathlib.Path(__file__).parent.parent / "supabase/functions/_shared/cnn/scissors_weights.ts")
