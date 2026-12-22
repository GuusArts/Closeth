"""Traint één CNN (MobileNetV3-Large, voorgetraind op ImageNet) met vier uitgangen:
type, kleuren, patroon en materiaal.

    python train.py <datamap> <uitvoermap> [--epochs 12] [--steps 220]
"""
import argparse, copy, json, math, queue, threading, time

import numpy as np
import torch
import torch.nn.functional as F
import torchvision

import labels as L

SIZE, INPUT = 208, 192
MEAN = torch.tensor([0.485, 0.456, 0.406]).view(1, 3, 1, 1)
STD = torch.tensor([0.229, 0.224, 0.225]).view(1, 3, 1, 1)
CAT = [L.CATEGORY_OF[t] for t in L.TYPES]
CATS = sorted(set(CAT))
CAT_IDX = torch.tensor([CATS.index(c) for c in CAT])


class ClothingNet(torch.nn.Module):
    def __init__(self, pretrained=True):
        super().__init__()
        w = torchvision.models.MobileNet_V3_Large_Weights.IMAGENET1K_V2 if pretrained else None
        base = torchvision.models.mobilenet_v3_large(weights=w)
        self.features = base.features
        self.neck = torch.nn.Sequential(torch.nn.Linear(960, 512), torch.nn.Hardswish(), torch.nn.Dropout(0.2))
        self.out = torch.nn.Linear(512, sum(self.sizes()))

    @staticmethod
    def sizes():
        return [len(L.TYPES), len(L.COLORS), len(L.PATTERNS), len(L.MATERIALS)]

    def embed(self, x):
        """De vingerafdruk: 512 getallen, genormaliseerd voor het pasmodel."""
        return self.neck[1](self.neck[0](self.features(x).mean((2, 3))))

    def forward(self, x):
        return self.out(self.neck[2](self.embed(x)))


class Data:
    def __init__(self, root):
        m = np.load(f"{root}/meta.npz")
        self.meta = {k: m[k] for k in m.files}
        n = len(self.meta["split"])
        self.img = np.memmap(f"{root}/img.bin", np.uint8, "r", shape=(n, SIZE, SIZE, 3))
        self.mask = np.memmap(f"{root}/mask.bin", np.uint8, "r", shape=(n, SIZE, SIZE))
        # Oudere metadata kent de later toegevoegde soorten nog niet: "Shoes" kan ook een laars zijn.
        old = self.meta["allowed"]
        if old.shape[1] < len(L.TYPES):
            new = np.zeros((n, len(L.TYPES)), bool)
            new[:, :old.shape[1]] = old
            shoe = [L.TYPES.index(t) for t in L.CLOTHING["Shoes"]]
            new[old[:, shoe[:-1]].all(1), shoe[-1]] = True
            self.meta["allowed"] = new

    def load(self, idx):
        order = np.argsort(idx)
        inv = np.argsort(order)
        x = torch.from_numpy(self.img[idx[order]][inv]).permute(0, 3, 1, 2).float().div_(255)
        m = torch.from_numpy(self.mask[idx[order]][inv]).unsqueeze(1).float().div_(255)
        y = {k: torch.from_numpy(self.meta[k][idx].astype(np.float32 if k in ("color", "allowed") else np.int64))
             for k in ("allowed", "color", "pattern", "material", "source")}
        return x, m, y


def sample_weights(meta):
    """Vaste mix van bronnen, en binnen een bron zeldzame types en patronen vaker."""
    w = np.zeros(len(meta["split"]))
    share = {0: 0.42, 1: 0.24, 2: 0.27, 3: 0.07}
    key = meta["allowed"].argmax(1)
    for s, part in share.items():
        i = np.where((meta["source"] == s) & (meta["split"] == 0))[0]
        cnt = np.bincount(key[i], minlength=len(L.TYPES))
        v = 1 / np.sqrt(cnt[key[i]])
        p = meta["pattern"][i]
        v *= np.where(p > 0, 2.0, 1.0)
        w[i] = part * v / v.sum()
    return w / w.sum()


def augment(x, m, src, bg_pool, g, with_mask=False, photos=0.45):
    """Willekeurige stand, uitsnede, achtergrond en belichting; alles per batch."""
    n = len(x)
    r = lambda lo, hi: torch.rand(n, generator=g) * (hi - lo) + lo
    real = src >= 2
    ang = r(-25, 25) * math.pi / 180 * torch.where(real, 0.7, 1.0)
    zoom = torch.where(real, r(0.75, 1.15), r(0.95, 1.9))  # >1: kledingstuk kleiner in beeld
    asp, flip = r(0.88, 1.14), torch.where(torch.rand(n, generator=g) < 0.5, -1.0, 1.0)
    shift = (zoom - 0.75).clamp(min=0.05) * 0.4
    theta = torch.stack([
        torch.stack([ang.cos() * zoom * asp * flip, -ang.sin() * zoom, r(-1, 1) * shift], 1),
        torch.stack([ang.sin() * zoom * flip, ang.cos() * zoom / asp, r(-1, 1) * shift], 1)], 1)
    grid = F.affine_grid(theta, (n, 3, INPUT, INPUT), align_corners=False)
    xm = F.grid_sample(torch.cat([x * m, m], 1), grid, align_corners=False)
    fg, a = xm[:, :3], xm[:, 3:].clamp(0, 1)

    # Achtergronden: effen, verloop + ruis, of een (vervaagde) foto.
    base = torch.rand(n, 3, 1, 1, generator=g)
    base = torch.where(torch.rand(n, 1, 1, 1, generator=g) < 0.5, base.mean(1, keepdim=True).expand(-1, 3, -1, -1) * 0.7 + 0.3 * base, base)
    low = F.interpolate(torch.rand(n, 3, 4, 4, generator=g), size=(INPUT, INPUT), mode="bilinear", align_corners=False)
    noise = torch.rand(n, 1, INPUT, INPUT, generator=g)
    bg = base + (low - 0.5) * r(0, 0.6).view(-1, 1, 1, 1) + (noise - 0.5) * r(0, 0.2).view(-1, 1, 1, 1)
    photo = bg_pool[torch.randint(len(bg_pool), (n,), generator=g)]
    k = int(torch.randint(1, 5, (1,), generator=g)) * 2 + 1
    photo = F.avg_pool2d(photo, k, 1, k // 2)[:, :, 8:8 + INPUT, 8:8 + INPUT]
    bg = torch.where((torch.rand(n, generator=g) < photos).view(-1, 1, 1, 1), photo, bg)
    out = fg + bg * (1 - a)

    # Belichting en lichte kleurzweem; niet te veel, want kleur is ook een label.
    out = (out - 0.5) * r(0.75, 1.25).view(-1, 1, 1, 1) + 0.5 + r(-0.12, 0.12).view(-1, 1, 1, 1)
    out = out * (1 + (torch.rand(n, 3, 1, 1, generator=g) - 0.5) * 0.12)
    if torch.rand(1, generator=g) < 0.25:  # onscherpte
        out = F.avg_pool2d(out, 3, 1, 1)
    out = (out.clamp(0, 1) - MEAN) / STD
    return (out, a) if with_mask else out


def plain(x, m, src):
    """Testbeeld: middenuitsnede; losse stukken op een neutraal lichte achtergrond."""
    out = x * m + (1 - m) * torch.where((src >= 2).view(-1, 1, 1, 1), x, torch.full_like(x, 0.82))
    out = F.interpolate(out, size=(INPUT, INPUT), mode="bilinear", align_corners=False, antialias=True)
    return (out - MEAN) / STD


def split_out(z):
    return torch.split(z, ClothingNet.sizes(), 1)


def loss_fn(z, y, pat_w, mat_w):
    t, c, p, m = split_out(z)
    lp = t.log_softmax(1)
    type_loss = -(torch.logsumexp(lp.masked_fill(y["allowed"] == 0, -1e9), 1)) * 0.95 - lp.mean(1) * 0.05
    # Extra straf als zelfs de hoofdcategorie niet klopt.
    cat = torch.zeros(len(lp), len(CATS)).index_add_(1, CAT_IDX, lp.exp())
    ok = torch.zeros(len(lp), len(CATS)).index_add_(1, CAT_IDX, y["allowed"]) > 0
    cat_loss = -torch.log((cat * ok).sum(1).clamp(min=1e-6))
    loss = type_loss.mean() + 0.5 * cat_loss.mean()
    k = y["color"][:, 0] >= 0
    if k.any():
        loss = loss + 1.5 * F.binary_cross_entropy_with_logits(c[k], y["color"][k], pos_weight=torch.full((c.shape[1],), 2.0))
    if (y["pattern"] >= 0).any():
        loss = loss + 0.5 * F.cross_entropy(p, y["pattern"], weight=pat_w, ignore_index=-1, label_smoothing=0.05)
    if (y["material"] >= 0).any():
        loss = loss + 0.25 * F.cross_entropy(m, y["material"], weight=mat_w, ignore_index=-1)
    return loss


@torch.no_grad()
def predict(model, data, idx, bs=128):
    model.eval()
    zs = []
    for i in range(0, len(idx), bs):
        x, m, y = data.load(idx[i:i + bs])
        zs.append(model(plain(x, m, y["source"]).to(memory_format=torch.channels_last)))
    return torch.cat(zs)


def metrics(z, data, idx):
    t, c, p, m = split_out(z)
    meta = data.meta
    allowed = torch.from_numpy(meta["allowed"][idx])
    src, best = meta["source"][idx], t.argmax(1)
    hit = allowed[torch.arange(len(best)), best].numpy()
    cat = torch.zeros(len(t), len(CATS)).index_add_(1, CAT_IDX, t.softmax(1)).argmax(1)
    cat_hit = (torch.zeros(len(t), len(CATS)).index_add_(1, CAT_IDX, allowed.float())[torch.arange(len(cat)), cat] > 0).numpy()
    out = {}
    for s, name in enumerate(["secondhand", "product", "telefoon", "negatief"]):
        if (src == s).any():
            out[name] = {"type": round(float(hit[src == s].mean()), 4), "categorie": round(float(cat_hit[src == s].mean()), 4)}
    col = meta["color"][idx]
    k = col[:, 0] >= 0
    if k.any():
        out["kleur"] = round(float(col[k][np.arange(k.sum()), c.argmax(1).numpy()[k]].mean()), 4)
    for name, zz in (("pattern", p), ("material", m)):
        yy = meta[name][idx]
        k = yy >= 0
        if k.any():
            out[name] = round(float((zz.argmax(1).numpy()[k] == yy[k]).mean()), 4)
    return out


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("data"); ap.add_argument("out")
    ap.add_argument("--epochs", type=int, default=12); ap.add_argument("--steps", type=int, default=220)
    ap.add_argument("--bs", type=int, default=64); ap.add_argument("--lr", type=float, default=1.2e-3)
    a = ap.parse_args()
    torch.manual_seed(0); torch.set_num_threads(4)
    data = Data(a.data)
    rng, g = np.random.default_rng(0), torch.Generator().manual_seed(0)
    w = sample_weights(data.meta)
    total = a.epochs * a.steps
    neg = np.where((data.meta["source"] == 3) & (data.meta["split"] == 0))[0]
    bg_pool = torch.from_numpy(data.img[neg[::4]]).permute(0, 3, 1, 2).float() / 255
    bg_pool = bg_pool.contiguous()

    q = queue.Queue(6)
    def feed():
        for _ in range(total):
            q.put(data.load(rng.choice(len(w), a.bs, replace=False, p=w)))
    threading.Thread(target=feed, daemon=True).start()

    model = ClothingNet().to(memory_format=torch.channels_last)
    ema = copy.deepcopy(model)
    head = list(model.neck.parameters()) + list(model.out.parameters())
    opt = torch.optim.AdamW([{"params": model.features.parameters(), "lr": a.lr * 0.35}, {"params": head, "lr": a.lr}], weight_decay=0.03)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, [a.lr * 0.35, a.lr], total_steps=total, pct_start=0.12)

    def class_weight(y, n):
        c = np.bincount(y[(y >= 0) & (data.meta["split"] == 0)], minlength=n)
        v = 1 / np.sqrt(np.maximum(c, 200))
        return torch.tensor(v / v.mean(), dtype=torch.float32)
    pw = class_weight(data.meta["pattern"], len(L.PATTERNS))
    mw = class_weight(data.meta["material"], len(L.MATERIALS))
    val = np.where(data.meta["split"] == 1)[0]
    t0, run = time.time(), 0.0
    for step in range(1, total + 1):
        x, m, y = q.get()
        model.train()
        z = model(augment(x, m, y["source"], bg_pool, g).to(memory_format=torch.channels_last))
        loss = loss_fn(z, y, pw, mw)
        opt.zero_grad(); loss.backward()
        torch.nn.utils.clip_grad_norm_(model.parameters(), 5.0)
        opt.step(); sched.step()
        run += loss.item()
        d = min(0.995, step / (step + 20))
        with torch.no_grad():
            for e, p in zip(ema.state_dict().values(), model.state_dict().values()):
                e.lerp_(p, 1 - d) if e.is_floating_point() else e.copy_(p)
        if step % 20 == 0:
            print(f"stap {step}/{total} loss {run / 20:.3f} {step * a.bs / (time.time() - t0):.0f} beelden/s", flush=True); run = 0.0
        if step % a.steps == 0:
            print("VAL", step // a.steps, json.dumps(metrics(predict(ema, data, val), data, val)), flush=True)
            torch.save(ema.state_dict(), f"{a.out}/model.pt")
    test = np.where(data.meta["split"] == 2)[0]
    print("TEST", json.dumps(metrics(predict(ema, data, test), data, test)), flush=True)
