"""Derde ronde: de herkenner leert van winkelfoto's, zonder telefoonfoto's te vergeten.

    python shop_train.py <datamap> <map vorige ronde> <uitvoermap> [stappen]

Winkelfoto's (shop_data.py) worden in de app haast zonder bewerking bekeken: strak, op wit. De eerste rondes plakten elk los
stuk op een andere achtergrond en kenden dat beeld dus slecht. Hier blijft de helft van de winkelfoto's zoals hij is.
Het oude netwerk kijkt mee bij alles wat geen winkelfoto is: wijkt het nieuwe daar te ver van af, dan kost dat punten.
"""
import copy, io, json, queue, sys, threading, time

import numpy as np
import torch
import torch.nn.functional as F
from PIL import Image

import labels as L
import train as T


MIX = 0.2  # gekozen op de validatiefoto's


class Shop:
    def __init__(self, root):
        m = np.load(f"{root}/shop.npz")
        self.meta = {k: m[k] for k in m.files}
        self.off = self.meta.pop("offset")
        self.jpg = np.memmap(f"{root}/shop_jpg.bin", np.uint8, "r")

    def images(self, idx):
        a = np.stack([np.asarray(Image.open(io.BytesIO(self.jpg[self.off[i]:self.off[i + 1]].tobytes()))) for i in idx])
        return torch.from_numpy(a).permute(0, 3, 1, 2)

    def labels(self, idx):
        return {k: torch.from_numpy(self.meta[k][idx].astype(np.float32 if k in ("color", "allowed") else np.int64))
                for k in ("allowed", "color", "pattern", "material")}


def shop_plain(x):
    """Zoals de app een winkelfoto bekijkt: het hele beeld, zonder achtergrondtruc."""
    x = F.interpolate(x.float() / 255, size=(T.INPUT, T.INPUT), mode="bilinear", align_corners=False, antialias=True)
    return (x - T.MEAN) / T.STD


def shop_mask(x):
    """Wat niet de egale achtergrond is. Grof, maar goed genoeg om een andere achtergrond onder te plakken."""
    x = x.float()
    edge = torch.cat([x[:, :, 0], x[:, :, -1], x[:, :, :, 0], x[:, :, :, -1]], 2).median(2).values.view(-1, 3, 1, 1)
    m = ((x - edge).abs().amax(1, keepdim=True) > 10).float()
    return F.max_pool2d(-F.max_pool2d(-F.max_pool2d(m, 5, 1, 2), 5, 1, 2), 3, 1, 1)


def shop_weights(m):
    """Zeldzame soorten, patronen en stoffen vaker; T-shirts en jurken minder."""
    k = m["split"] == 0
    cnt = np.bincount(m["allowed"][k].argmax(1), minlength=len(L.TYPES))
    w = 1 / np.sqrt(np.maximum(cnt[m["allowed"].argmax(1)], 1))
    for name, n in (("pattern", len(L.PATTERNS)), ("material", len(L.MATERIALS))):
        y = m[name]; c = np.bincount(y[k & (y >= 0)], minlength=n)
        w *= np.where(y >= 0, 1.6 * np.sqrt(np.median(c) / np.maximum(c[y], 1)).clip(.5, 2.5), 1)
    w = w * k * np.where(m["men"], 1.5, 1)
    return w / w.sum()


if __name__ == "__main__":
    ROOT, FIRST, OUT = sys.argv[1:4]
    STEPS = int(sys.argv[4]) if len(sys.argv) > 4 else 2000
    OLD, NEW = 32, 32
    torch.manual_seed(2); torch.set_num_threads(int(sys.argv[5]) if len(sys.argv) > 5 else 4)
    g = torch.Generator().manual_seed(2)
    data, shop = T.Data(ROOT), Shop(ROOT)
    w, sw = T.sample_weights(data.meta), shop_weights(shop.meta)
    neg = np.where((data.meta["source"] == 3) & (data.meta["split"] == 0))[0]
    bg = torch.from_numpy(data.img[neg[::4]]).permute(0, 3, 1, 2).float() / 255

    q = queue.Queue(6)
    def feed(seed):
        rng = np.random.default_rng(seed)
        while True:
            si = rng.choice(len(sw), NEW, replace=False, p=sw)
            q.put((data.load(rng.choice(len(w), OLD, replace=False, p=w)), shop.images(si), shop.labels(si)))
    threading.Thread(target=feed, args=(2,), daemon=True).start()

    model = T.ClothingNet(False); model.load_state_dict(torch.load(f"{FIRST}/model.pt")); model.to(memory_format=torch.channels_last)
    teacher = copy.deepcopy(model).eval().requires_grad_(False)
    ema = copy.deepcopy(model)
    head = list(model.neck.parameters()) + list(model.out.parameters())
    opt = torch.optim.AdamW([{"params": model.features.parameters(), "lr": 2.5e-4}, {"params": head, "lr": 6e-4}], weight_decay=0.03)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, [2.5e-4, 6e-4], total_steps=STEPS, pct_start=0.1)

    def cw(name, n):
        y = np.concatenate([data.meta[name][data.meta["split"] == 0], shop.meta[name][shop.meta["split"] == 0]])
        v = 1 / np.sqrt(np.maximum(np.bincount(y[y >= 0], minlength=n), 400))
        return torch.tensor(v / v.mean(), dtype=torch.float32)
    pw, mw = cw("pattern", len(L.PATTERNS)), cw("material", len(L.MATERIALS))

    t0, run = time.time(), np.zeros(2)
    for step in range(1, STEPS + 1):
        (x, m, y), sx, sy = q.get()
        a = T.augment(x, m, y["source"], bg, g)
        mask = shop_mask(sx)
        # De helft strak zoals de winkel hem toont (wel een beetje schuiven en spiegelen), de helft op een andere achtergrond.
        sa = T.augment(sx.float() / 255, mask, torch.ones(NEW, dtype=torch.long), bg, g)
        th = torch.eye(2, 3).repeat(NEW, 1, 1) * (torch.rand(NEW, 1, 1, generator=g) * .3 + .85)
        th[:, 0, 0] *= torch.where(torch.rand(NEW, generator=g) < .5, -1., 1.)
        th[:, :, 2] = (torch.rand(NEW, 2, generator=g) - .5) * .16
        sp = F.grid_sample(sx.float() / 255, F.affine_grid(th, (NEW, 3, T.INPUT, T.INPUT), align_corners=False), padding_mode="border", align_corners=False)
        sp = ((sp * (torch.rand(NEW, 1, 1, 1, generator=g) * .16 + .92)).clamp(0, 1) - T.MEAN) / T.STD
        sa = torch.where((torch.rand(NEW, generator=g) < .5).view(-1, 1, 1, 1), sa, sp)
        xx = torch.cat([a, sa]).to(memory_format=torch.channels_last)
        yy = {k: torch.cat([y[k], sy[k]]) for k in sy}
        model.train()
        z = model(xx)
        loss = T.loss_fn(z, yy, pw, mw)
        with torch.no_grad():
            old = teacher(xx[:OLD])
        keep = sum(F.kl_div(n.log_softmax(1), o.softmax(1), reduction="batchmean") for n, o in zip(T.split_out(z[:OLD])[::2], T.split_out(old)[::2]))
        opt.zero_grad(); (loss + 0.4 * keep).backward()
        torch.nn.utils.clip_grad_norm_(model.parameters(), 5.0)
        opt.step(); sched.step()
        with torch.no_grad():
            d = min(0.995, step / (step + 20))
            for e, p in zip(ema.state_dict().values(), model.state_dict().values()):
                e.lerp_(p, 1 - d) if e.is_floating_point() else e.copy_(p)
        run += [loss.item(), keep.item()]
        if step % 25 == 0:
            print(f"stap {step}/{STEPS} fout {run[0] / 25:.3f} afstand {run[1] / 25:.3f} {(time.time() - t0) / step:.2f} s/stap", flush=True); run[:] = 0
        if step % 200 == 0:
            torch.save(ema.state_dict(), f"{OUT}/model.pt")
    # Een vijfde van het oude netwerk erdoor: op winkelfoto's even goed, en iets beter op telefoonfoto's en op 'dit is geen kleding'.
    old = teacher.state_dict()
    torch.save({k: v.lerp(old[k], MIX) if v.is_floating_point() else v for k, v in ema.state_dict().items()}, f"{OUT}/model.pt")
