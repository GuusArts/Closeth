"""Leert kleding uitknippen: welke beeldpunten horen bij het kledingstuk?

    python train_cutout.py <datamap> <map met model.pt> [stappen]

Gebruikt de bevroren lagen van de herkenner, dus in de app is een keer kijken genoeg.
De voorbeelden zijn stukken waarvan de achtergrond al weg was, geplakt op andere
achtergronden: daarvan weten we precies waar het kledingstuk zit.
"""
import sys, time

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


if __name__ == "__main__":
    root, run = sys.argv[1:3]
    steps = int(sys.argv[3]) if len(sys.argv) > 3 else 1400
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
        return T.augment(x, a, torch.ones(len(x), dtype=torch.long), bg, g, with_mask=True)

    pool_idx = {0: pool(0), 2: pool(2)}
    model = T.ClothingNet(False); model.load_state_dict(torch.load(f"{run}/model.pt")); model.eval()
    model.to(memory_format=torch.channels_last)
    cut = Cutout().to(memory_format=torch.channels_last)
    opt = torch.optim.AdamW(cut.parameters(), 3e-3, weight_decay=1e-4)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, 3e-3, total_steps=steps)
    t0, run_loss = time.time(), 0.0
    for step in range(1, steps + 1):
        x, a = batch(24, 0, "train")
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
    cut.eval(); iou = []
    with torch.no_grad():
        for _ in range(20):
            x, a = batch(48, 2, "test")
            p, y = cut(look(model, x)) > 0, F.avg_pool2d(a, 2) > 0.5
            iou += ((p & y).sum((1, 2, 3)) / (p | y).sum((1, 2, 3)).clamp(min=1)).tolist()
    print(f"UITKNIPPEN overlap op testset: gemiddeld {np.mean(iou):.1%}, slechtste 10%: {np.quantile(iou, 0.1):.1%}")
    torch.save(cut.state_dict(), f"{run}/cutout.pt")
