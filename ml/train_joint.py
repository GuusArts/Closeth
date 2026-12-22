"""Tweede ronde: laarzen erbij, en de vingerafdruk leren gebruiken voor 'past bij elkaar'.

    python train_joint.py <datamap> <map eerste ronde> <uitvoermap> [stappen]

Elke stap ziet het netwerk herkenningsbeelden (zoals in ronde een) en complete outfits.
"""
import copy, json, re, sys, time

import numpy as np
import torch
import torch.nn.functional as F

import labels as L
import train as T
from outfit_data import Outfits
from train_outfits import MAX, OutfitNet, pad

ROOT, FIRST, OUT = sys.argv[1:4]
STEPS = int(sys.argv[4]) if len(sys.argv) > 4 else 900
SETS, RECOG, PV_LABEL = 14, 28, 8


def grow(sd):
    """Voegt de uitgang voor nieuwe soorten toe aan de gewichten van ronde een."""
    extra = sum(T.ClothingNet.sizes()) - len(sd["out.bias"])
    at = len(L.TYPES) - extra
    shoe = [L.TYPES.index(t) for t in L.CLOTHING["Shoes"][:-1]]
    for k in ("out.weight", "out.bias"):
        v = sd[k]
        sd[k] = torch.cat([v[:at], v[shoe].mean(0, keepdim=True).repeat(extra, *[1] * (v.dim() - 1)), v[at:]])
    return sd


if __name__ == "__main__":
    torch.manual_seed(1); torch.set_num_threads(4)
    rng, g = np.random.default_rng(1), torch.Generator().manual_seed(1)
    data, o = T.Data(ROOT), Outfits(ROOT)
    img = np.memmap(f"{ROOT}/pv_img.bin", np.uint8, "r").reshape(-1, T.SIZE, T.SIZE, 3)
    w = T.sample_weights(data.meta)
    neg = np.where((data.meta["source"] == 3) & (data.meta["split"] == 0))[0]
    bg = torch.from_numpy(data.img[neg[::4]]).permute(0, 3, 1, 2).float() / 255

    # Soortlabels van Polyvore, alleen uit trainingsoutfits.
    train_items = np.unique(np.concatenate(o.sets["train"]))
    test_items = np.unique(np.concatenate(o.sets["test"]))
    lab = np.full(len(o.names), -1)
    for n, name in enumerate(o.names):
        for r, (pattern, _) in enumerate(L.POLYVORE):
            if re.search(pattern, name.lower()):
                lab[n] = r; break
    allowed = np.zeros((len(L.POLYVORE), len(L.TYPES)), np.float32)
    for r, (_, types) in enumerate(L.POLYVORE):
        allowed[r, [L.TYPES.index(t) for t in types]] = 1
    pool = train_items[lab[train_items] >= 0]
    p = 1 / np.sqrt(np.bincount(lab[pool], minlength=len(L.POLYVORE)))[lab[pool]]
    p[lab[pool] == 0] *= 2.5  # laarzen zijn nieuw
    p /= p.sum()

    def pv(idx):
        a = torch.from_numpy(img[np.asarray(idx)]).permute(0, 3, 1, 2)
        mask = (a != 209).any(1, keepdim=True).float()
        return a.float() / 255, mask

    model = T.ClothingNet(False)
    model.load_state_dict(grow(torch.load(f"{FIRST}/model.pt")))
    model.to(memory_format=torch.channels_last)
    judge = OutfitNet([len(L.COLORS), len(L.PATTERNS), 512])
    judge.load_state_dict(torch.load(f"{FIRST}/outfit.pt"))
    ema = copy.deepcopy(model)
    opt = torch.optim.AdamW([{"params": model.features.parameters(), "lr": 2e-4},
                             {"params": list(model.neck.parameters()) + list(model.out.parameters()), "lr": 4e-4},
                             {"params": judge.parameters(), "lr": 5e-4}], weight_decay=0.03)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, [2e-4, 4e-4, 5e-4], total_steps=STEPS, pct_start=0.1)
    def cw(y, n):
        v = 1 / np.sqrt(np.maximum(np.bincount(y[(y >= 0) & (data.meta["split"] == 0)], minlength=n), 200))
        return torch.tensor(v / v.mean(), dtype=torch.float32)
    pw, mw = cw(data.meta["pattern"], len(L.PATTERNS)), cw(data.meta["material"], len(L.MATERIALS))

    cat_all, sets = o.cat, o.sets["train"]
    t0, run = time.time(), np.zeros(2)
    for step in range(1, STEPS + 1):
        x, m, y = data.load(rng.choice(len(w), RECOG, replace=False, p=w))
        li = rng.choice(pool, PV_LABEL, replace=False, p=p)
        lx, lm = pv(li)
        y = {"allowed": torch.cat([y["allowed"], torch.from_numpy(allowed[lab[li]])]),
             "color": torch.cat([y["color"], torch.full((PV_LABEL, len(L.COLORS)), -1.0)]),
             "pattern": torch.cat([y["pattern"], torch.full((PV_LABEL,), -1)]),
             "material": torch.cat([y["material"], torch.full((PV_LABEL,), -1)]),
             "source": torch.cat([y["source"], torch.ones(PV_LABEL, dtype=torch.long)])}
        rec = T.augment(torch.cat([x, lx]), torch.cat([m, lm]), y["source"], bg, g)

        batch = [list(rng.permutation(sets[i])[:5]) for i in rng.integers(len(sets), size=SETS)]
        flat = [i for s in batch for i in s]
        ox, om = pv(flat)
        # Outfits half met, half zonder geplakte achtergrond: de vingerafdruk moet tegen echte foto's kunnen.
        oa = T.augment(ox, om, torch.ones(len(flat), dtype=torch.long), bg, g)
        plain = T.plain(ox, om, torch.ones(len(flat), dtype=torch.long))
        oa = torch.where((torch.rand(len(flat), generator=g) < 0.5).view(-1, 1, 1, 1), oa, plain)

        model.train(); judge.train()
        f = model.embed(torch.cat([rec, oa]).to(memory_format=torch.channels_last))
        zr = model.out(model.neck[2](f))
        n = len(rec)
        recog = T.loss_fn(zr[:n], y, pw, mw)
        _, c, pt, _ = T.split_out(zr[n:])
        feats = [c.sigmoid(), pt.softmax(1), F.normalize(f[n:], dim=1) * 8]

        # Echte outfit tegen elf varianten met vervangers van dezelfde soort uit andere outfits in DEZE stap.
        # Niet uit een geheugen met oudere waarden: dan herkent het netwerk het verschil in versheid
        # in plaats van te kijken of iets past.
        NEG, k = 11, 0
        cats = torch.from_numpy(cat_all[flat])
        owner = np.repeat(np.arange(SETS), [len(s) for s in batch])
        idx, mask = np.zeros((SETS, NEG + 1, MAX), np.int64), np.zeros((SETS, MAX), bool)
        for r, s in enumerate(batch):
            idx[r, :, :len(s)] = np.arange(k, k + len(s)); mask[r, :len(s)] = True
            for q in range(1, NEG + 1):
                other = [np.where((cat_all[flat] == cat_all[i]) & (owner != r))[0] for i in s]
                can = np.array([len(v) > 0 for v in other])
                swap = (rng.random(len(s)) < rng.choice([0.0, 0.4, 1.0])) & can
                if can.any():
                    swap[rng.choice(np.where(can)[0])] = True
                for i in np.where(swap)[0]:
                    idx[r, q, i] = rng.choice(other[i])
            k += len(s)
        idx = torch.from_numpy(idx).view(-1, MAX)
        s = judge([v[idx] for v in feats], cats[idx], torch.from_numpy(mask).repeat_interleave(NEG + 1, 0)).sum(1).view(SETS, -1)
        match = F.cross_entropy(s, torch.zeros(SETS, dtype=torch.long))
        loss = recog + 0.8 * match
        opt.zero_grad(); loss.backward()
        torch.nn.utils.clip_grad_norm_(model.parameters(), 5.0); torch.nn.utils.clip_grad_norm_(judge.parameters(), 5.0)
        opt.step(); sched.step()
        with torch.no_grad():
            d = min(0.995, step / (step + 20))
            for e, q in zip(ema.state_dict().values(), model.state_dict().values()):
                e.lerp_(q, 1 - d) if e.is_floating_point() else e.copy_(q)
        run += [recog.item(), match.item()]
        if step % 25 == 0:
            print(f"stap {step}/{STEPS} herkennen {run[0] / 25:.3f} past-bij {run[1] / 25:.3f} (gokken = 2.485) {(time.time() - t0) / step:.2f} s/stap", flush=True); run[:] = 0
        if step % 150 == 0 or step == STEPS:
            torch.save(ema.state_dict(), f"{OUT}/model.pt")
    test = np.where(data.meta["split"] == 2)[0]
    print("TEST", json.dumps(T.metrics(T.predict(ema, data, test), data, test)), flush=True)
    ti = test_items[lab[test_items] >= 0]
    ti = np.sort(rng.choice(ti, 1500, replace=False))
    ema.eval()
    with torch.no_grad():
        best = torch.cat([ema(T.plain(*pv(ti[i:i + 100]), torch.ones(len(ti[i:i + 100])))).split(T.ClothingNet.sizes(), 1)[0].argmax(1) for i in range(0, len(ti), 100)]).numpy()
    hit = allowed[lab[ti], best] > 0
    boots = lab[ti] == 0
    print(f"Polyvore-test: type goed {hit.mean():.1%}, laarzen {hit[boots].mean():.1%} (n={boots.sum()})", flush=True)
