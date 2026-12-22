"""Leert kleding uitknippen: welke beeldpunten horen bij het kledingstuk?

    python train_cutout.py <datamap> <map met model.pt> [stappen]

Gebruikt de bevroren lagen van de herkenner, dus in de app is een keer kijken genoeg.
De voorbeelden zijn stukken waarvan de achtergrond al weg was, geplakt op andere
achtergronden: daarvan weten we precies waar het kledingstuk zit. Die achtergronden zijn
vloeren, kleden en dekbedden uit de hoeken van telefoonfoto's; zonder die blijft er in
de praktijk beddengoed aan de kleding hangen.

Staat er al een cutout.pt in de map, dan traint het daarop verder.
"""
import pathlib, sys, time

import numpy as np
import torch
import torch.nn.functional as F
import torchvision

import labels as L
import train as T
from export import TAPS

CH, WIDTH = [16, 24, 40, 112, 960], 48


class Cutout(torch.nn.Module):
    def __init__(self):
        super().__init__()
        act = torch.nn.Hardswish
        block = torchvision.ops.Conv2dNormActivation
        self.side = torch.nn.ModuleList([torch.nn.Conv2d(c, WIDTH, 1) for c in CH])
        self.mix = torch.nn.ModuleList([torch.nn.Sequential(block(WIDTH, WIDTH, 3, groups=WIDTH, activation_layer=act),
                                                            block(WIDTH, WIDTH, 1, activation_layer=act)) for _ in range(4)])
        self.last = torch.nn.Conv2d(WIDTH, 1, 1)

    def forward(self, taps):
        x = self.side[4](taps[4])
        for k in (3, 2, 1, 0):
            x = self.mix[k](F.interpolate(x, scale_factor=2, mode="nearest") + self.side[k](taps[k]))
        return self.last(x)  # 96 x 96


def look(model, x):
    taps = []
    for i, f in enumerate(model.features):
        x = f(x)
        if i in TAPS:
            taps.append(x)
    return taps


@torch.no_grad()
def floors(model, cut, data, idx):
    """Achtergrondvlakken: hoeken van telefoonfoto's waar zeker geen kleding ligt."""
    out, P = [], T.SIZE // 4
    for i in range(0, len(idx), 64):
        x, inside, y = data.load(idx[i:i + 64])
        z = F.interpolate(cut(look(model, T.plain(x, inside, y["source"]))), size=(T.SIZE, T.SIZE), mode="nearest").sigmoid()
        for k in range(len(x)):
            ys, xs = torch.where(inside[k, 0] > 0.5)
            y0, y1, x0, x1 = int(ys.min()), int(ys.max()) + 1, int(xs.min()), int(xs.max()) + 1
            for a, b in ((y0, x0), (y0, x1 - P), (y1 - P, x0), (y1 - P, x1 - P)):
                if z[k, 0, a:a + P, b:b + P].mean() < 0.03:
                    p = x[k:k + 1, :, a:a + P, b:b + P]
                    # Spiegelend herhalen: grof (1x) of fijner (2x) patroon.
                    if len(out) % 2:
                        p = torch.cat([p, p.flip(3)], 3); p = torch.cat([p, p.flip(2)], 2)
                    out.append((F.interpolate(p, size=(T.SIZE, T.SIZE), mode="bilinear", align_corners=False)[0] * 255).byte())
    return torch.stack(out).float() / 255


def shake(x, a, g):
    """Echte foto met masker: zelfde stand voor beide, andere belichting."""
    n = len(x)
    r = lambda lo, hi: torch.rand(n, generator=g) * (hi - lo) + lo
    ang, zoom, flip = r(-0.35, 0.35), r(0.7, 1.25), torch.where(torch.rand(n, generator=g) < 0.5, -1.0, 1.0)
    theta = torch.stack([torch.stack([ang.cos() * zoom * flip, -ang.sin() * zoom, r(-0.15, 0.15)], 1),
                         torch.stack([ang.sin() * zoom * flip, ang.cos() * zoom, r(-0.15, 0.15)], 1)], 1)
    y = F.grid_sample(torch.cat([x, a], 1), F.affine_grid(theta, (n, 3, T.INPUT, T.INPUT), align_corners=False), align_corners=False, padding_mode="border")
    out = (y[:, :3] - 0.5) * r(0.75, 1.25).view(-1, 1, 1, 1) + 0.5 + r(-0.12, 0.12).view(-1, 1, 1, 1)
    return (out.clamp(0, 1) - T.MEAN) / T.STD, y[:, 3:]


if __name__ == "__main__":
    root, run = sys.argv[1:3]
    steps = int(sys.argv[3]) if len(sys.argv) > 3 else 700
    torch.manual_seed(2); torch.set_num_threads(4)
    rng, g = np.random.default_rng(2), torch.Generator().manual_seed(2)
    data = T.Data(root)
    from outfit_data import Outfits
    o = Outfits(root)
    pv = np.memmap(f"{root}/pv_img.bin", np.uint8, "r").reshape(-1, T.SIZE, T.SIZE, 3)
    m = data.meta
    loose = [L.TYPES.index(t) for t in L.TYPES if L.CATEGORY_OF[t] in ("shoes", "accessory")]
    def pool(split):
        # Productfoto's alleen van schoenen en accessoires: bij kleding staat er vaak een model in beeld.
        ok = (m["split"] == split) & ((m["source"] == 0) | ((m["source"] == 1) & m["allowed"][:, loose].any(1)))
        return np.where(ok)[0]
    items = {"train": np.unique(np.concatenate(o.sets["train"])), "test": np.unique(np.concatenate(o.sets["test"]))}
    neg = np.where((m["source"] == 3) & (m["split"] == 0))[0]
    bg = torch.from_numpy(data.img[neg[::4]]).permute(0, 3, 1, 2).float() / 255

    def batch(n, split, part):
        x, a, _ = data.load(rng.choice(pool_idx[split], n * 2 // 3, replace=False))
        i = torch.from_numpy(pv[rng.choice(items[part], n - n * 2 // 3, replace=False)]).permute(0, 3, 1, 2)
        x = torch.cat([x, i.float() / 255]); a = torch.cat([a, (i != 209).any(1, keepdim=True).float()])
        pool = beds[part]
        if part == "train":  # soms twee ondergronden in beeld, zoals een bed tegen een muur
            pick = pool[torch.randint(len(pool), (n,), generator=g)]
            for k in range(0, n, 3):
                at = int(torch.randint(40, T.SIZE - 40, (1,), generator=g))
                other = pool[int(torch.randint(len(pool), (1,), generator=g))]
                if k % 2: pick[k, :, :at] = other[:, :at]
                else: pick[k, :, :, :at] = other[:, :, :at]
            pool = torch.cat([pick, bg[torch.randint(len(bg), (n // 4,), generator=g)]])
        return T.augment(x, a, torch.ones(len(x), dtype=torch.long), pool, g, with_mask=True, photos=0.85)

    real = np.load(f"{run}/real_mask.npz") if pathlib.Path(f"{run}/real_mask.npz").exists() else None

    def mixed(n):
        """Een derde losse stukken op een andere ondergrond, twee derde echte foto's (als die maskers hebben)."""
        if real is None:
            return batch(n, 0, "train")
        k = rng.choice(len(real["idx"]), n * 2 // 3, replace=False)
        x, _, _ = data.load(real["idx"][k])
        x, a = shake(x, torch.from_numpy(real_mask[k]).unsqueeze(1).float(), g)
        x2, a2 = batch(n - len(k), 0, "train")
        return torch.cat([x, x2]), torch.cat([a, a2])

    real_mask = None if real is None else real["mask"]
    real = None if real is None else {"idx": real["idx"]}
    pool_idx = {0: pool(0), 2: pool(2)}
    model = T.ClothingNet(False); model.load_state_dict(torch.load(f"{run}/model.pt")); model.eval()
    model.to(memory_format=torch.channels_last)
    cut = Cutout().to(memory_format=torch.channels_last)
    if pathlib.Path(f"{run}/cutout.pt").exists():
        cut.load_state_dict(torch.load(f"{run}/cutout.pt"))
    cut.eval()
    phone = m["source"] == 2
    beds = {"train": floors(model, cut, data, np.where(phone & (m["split"] == 0))[0]),
            "test": floors(model, cut, data, np.where(phone & (m["split"] == 2))[0])}
    print("achtergronden uit telefoonfoto's:", len(beds["train"]), "training,", len(beds["test"]), "test", flush=True)

    def score():
        cut.eval(); iou = []
        with torch.no_grad():
            for _ in range(8):
                x, a = batch(48, 2, "test")
                p, y = cut(look(model, x)) > 0, F.avg_pool2d(a, 2) > 0.5
                iou += ((p & y).sum((1, 2, 3)) / (p | y).sum((1, 2, 3)).clamp(min=1)).tolist()
        cut.train()
        return f"overlap gemiddeld {np.mean(iou):.1%}, slechtste 10%: {np.quantile(iou, 0.1):.1%}"

    print("vooraf:", score(), flush=True)
    opt = torch.optim.AdamW(cut.parameters(), 3e-3, weight_decay=1e-4)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, 3e-3, total_steps=steps)
    t0, run_loss = time.time(), 0.0
    for step in range(1, steps + 1):
        x, a = mixed(24)
        with torch.no_grad():
            taps = look(model, x.to(memory_format=torch.channels_last))
        z, y = cut(taps), F.avg_pool2d(a, 2)
        p = z.sigmoid()
        dice = 1 - (2 * (p * y).sum((1, 2, 3)) + 1) / (p.sum((1, 2, 3)) + y.sum((1, 2, 3)) + 1)
        loss = F.binary_cross_entropy_with_logits(z, y) + dice.mean()
        opt.zero_grad(); loss.backward(); opt.step(); sched.step()
        run_loss += loss.item()
        if step % 100 == 0:
            print(f"stap {step}/{steps} verlies {run_loss / 100:.3f} {(time.time() - t0) / step:.2f} s/stap", flush=True); run_loss = 0
            torch.save(cut.state_dict(), f"{run}/cutout.pt")  # tussenstand, voor als het misgaat
    print("UITKNIPPEN op testset, op ondergronden van andere mensen:", score())
    torch.save(cut.state_dict(), f"{run}/cutout.pt")
