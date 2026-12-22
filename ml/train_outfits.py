"""Leert uit echte outfits hoe goed kledingstukken bij elkaar passen.

    python train_outfits.py <datamap> <uitvoermap>

Invoer per stuk is wat de herkenner al ziet: kleuren, patroon en een 'vingerafdruk'
(512 getallen). De score van een outfit is het gemiddelde over alle paren, en elk paar
is een som van drie aspecten:

    score(a, b) = kleur(a, b) + patroon(a, b) + stijl(a, b)

Daardoor is de uitleg in de app exact waar de score uit bestaat. De aspecten worden
na elkaar geleerd (kleur eerst), zodat 'stijl' alleen verklaart wat kleur en patroon
niet al verklaren.
"""
import json, sys, time

import numpy as np
import torch
import torch.nn.functional as F

from outfit_data import CATS, Outfits

ASPECTS = ["color", "pattern", "style"]
PAIR = torch.zeros(6, 6, dtype=torch.long)
for n, (i, j) in enumerate((i, j) for i in range(6) for j in range(i, 6)):
    PAIR[i, j] = PAIR[j, i] = n
MAX = 9


class Aspect(torch.nn.Module):
    """Symmetrische score voor een paar: maakt niet uit welk stuk eerst komt."""
    def __init__(self, dim, proj, hidden, drop):
        super().__init__()
        self.drop = torch.nn.Dropout(drop)
        self.proj = torch.nn.Linear(dim, proj)
        self.cat = torch.nn.Embedding(6, proj)
        self.pair = torch.nn.Embedding(21, hidden)
        self.h = torch.nn.Linear(proj * 2, hidden)
        self.o = torch.nn.Linear(hidden, 1)

    def forward(self, x, c, i, j):
        """x, c: losse stukken; i, j: welke stukken een paar vormen."""
        u = self.proj(self.drop(x)) + self.cat(c)
        a, b = u[i], u[j]
        h = self.h(torch.cat([a * b, (a - b).abs()], -1)) + self.pair(PAIR[c[i], c[j]])
        return self.o(F.relu(h)).squeeze(-1)


class OutfitNet(torch.nn.Module):
    def __init__(self, dims):
        super().__init__()
        self.parts = torch.nn.ModuleList([Aspect(dims[0], 24, 48, 0.0), Aspect(dims[1], 8, 24, 0.0), Aspect(dims[2], 64, 64, 0.35)])

    def forward(self, xs, c, mask, upto=3):
        """Gemiddelde paarscore per aspect. Rekent alleen echte stukken en paren uit."""
        n = c.shape[1]
        pos = torch.full(mask.shape, -1, dtype=torch.long)
        pos[mask] = torch.arange(int(mask.sum()))
        b, i, j = torch.nonzero((mask.unsqueeze(2) & mask.unsqueeze(1)) & torch.ones(n, n, dtype=torch.bool).triu(1), as_tuple=True)
        i, j, c = pos[b, i], pos[b, j], c[mask]
        count = torch.zeros(len(mask)).index_add_(0, b, torch.ones(len(b))).clamp(min=1)
        return torch.stack([torch.zeros(len(mask)).index_add_(0, b, self.parts[k](xs[k][mask], c, i, j)) / count for k in range(upto)], 1)


def pad(sets):
    idx, mask = np.zeros((len(sets), MAX), np.int64), np.zeros((len(sets), MAX), bool)
    for r, s in enumerate(sets):
        idx[r, :len(s)] = s; mask[r, :len(s)] = True
    return torch.from_numpy(idx), torch.from_numpy(mask)


def auc(y, s):
    order = np.argsort(s); r = np.empty(len(s)); r[order] = np.arange(1, len(s) + 1)
    y = np.asarray(y, bool)
    return (r[y].sum() - y.sum() * (y.sum() + 1) / 2) / (y.sum() * (~y).sum())


class Bench:
    """Vaste tests. 'zelfde soort' is het eerlijkst: elk stuk wordt vervangen door een ander stuk van
    dezelfde soort, dus het model kan niet winnen door alleen op de samenstelling te letten."""
    def __init__(self, o, split, seed=5):
        rng = np.random.default_rng(seed)
        self.sets = o.sets[split]
        pool = np.unique(np.concatenate(self.sets))
        by = {c: pool[o.cat[pool] == c] for c in range(6)}
        swap = lambda s: [int(rng.choice(by[o.cat[i]])) for i in s]
        self.fake = [swap(s) for s in self.sets]
        self.blank = []
        for s in self.sets:
            k = int(rng.integers(len(s)))
            self.blank.append([s] + [s[:k] + [int(rng.choice(by[o.cat[s[k]]]))] + s[k + 1:] for _ in range(3)])
        self.official = o.compatibility() if split == "test" else None
        # Heren: alleen vervangen door andere herenstukken, anders is het verschil te makkelijk te zien.
        every = np.unique(np.concatenate([s for v in o.sets.values() for s in v]))
        him = {c: every[o.men[every] & (o.cat[every] == c)] for c in range(6)}
        self.men = [s for v in ("valid", "test") for s in o.sets[v] if o.men[s].all()]
        self.men_fake = [[[int(rng.choice(him[o.cat[i]])) for i in s] for s in self.men] for _ in range(10)]

    def run(self, score):
        a, b = score(self.sets), score(self.fake)
        y = np.r_[np.ones(len(a)), np.zeros(len(b))]
        fill = np.array([score([q[k] for q in self.blank]) for k in range(4)])
        out = {"AUC zelfde soort": auc(y, np.r_[a, b]), "vul in (1 van 4)": float((fill.argmax(0) == 0).mean())}
        if self.official:
            out["AUC officieel"] = auc([v for v, _ in self.official], score([s for _, s in self.official]))
            if len(self.men) > 20:
                real = score(self.men)
                fake = np.stack([score(f) for f in self.men_fake])
                out[f"heren (n={len(self.men)})"] = float((real > fake).mean())
        return {k: round(float(v), 4) for k, v in out.items()}


def scorer(net, feats, cat, upto):
    @torch.no_grad()
    def f(sets):
        net.eval(); out = []
        for i in range(0, len(sets), 1024):
            idx, mask = pad(sets[i:i + 1024])
            out.append(net([x[idx] for x in feats], cat[idx], mask, upto).sum(1))
        return torch.cat(out).numpy()
    return f


def train(o, feats, cat, out, epochs=(6, 5, 22), log=print):
    torch.manual_seed(0); rng = np.random.default_rng(0)
    net = OutfitNet([x.shape[1] for x in feats])
    sets = o.sets["train"]
    pool = np.unique(np.concatenate(sets))
    by = {c: pool[o.cat[pool] == c] for c in range(6)}
    him = {c: pool[o.men[pool] & (o.cat[pool] == c)] for c in range(6)}
    mens = np.array([o.men[s].all() for s in sets])
    weight = np.where(mens, 4.0, 1.0); weight /= weight.sum()  # heren zijn schaars in de data
    log(f"{len(sets)} outfits, waarvan {mens.sum()} heren", flush=True)
    val, NEG, t0 = Bench(o, "valid"), 7, time.time()
    for stage in range(3):
        params = list(net.parts[stage].parameters())
        opt = torch.optim.AdamW(params, lr=2e-3, weight_decay=0.02 if stage < 2 else 0.1)
        steps = epochs[stage] * (len(sets) // 128)
        sched = torch.optim.lr_scheduler.OneCycleLR(opt, 2e-3, total_steps=steps)
        best = (0, None)
        for ep in range(epochs[stage]):
            perm = rng.choice(len(sets), len(sets), p=weight)
            for b in range(len(sets) // 128):
                pos, mask = pad([sets[i] for i in perm[b * 128:(b + 1) * 128]])
                # Tegenvoorbeelden: vervang een of meer stukken door een ander stuk van dezelfde soort.
                neg = pos.unsqueeze(1).repeat(1, NEG, 1).numpy()
                c, n = o.cat[neg], mask.sum(1).numpy()
                change = rng.random(neg.shape) < rng.choice([0.0, 0.4, 1.0], (len(neg), NEG, 1))
                change[np.arange(len(neg))[:, None], np.arange(NEG)[None], (rng.random((len(neg), NEG)) * n[:, None]).astype(int)] = True
                for k in range(6):
                    w = change & (c == k) & mask.numpy()[:, None]
                    neg[w] = rng.choice(by[k], w.sum())
                    w &= mens[perm[b * 128:(b + 1) * 128]][:, None, None]
                    if w.any():
                        neg[w] = rng.choice(him[k], w.sum())
                idx = torch.cat([pos.unsqueeze(1), torch.from_numpy(neg)], 1).view(-1, MAX)
                net.train()
                s = net([x[idx] for x in feats], cat[idx], mask.repeat_interleave(NEG + 1, 0), stage + 1)
                total = (s[:, :-1].detach().sum(1) + s[:, -1]).view(-1, NEG + 1)
                loss = F.cross_entropy(total, torch.zeros(len(total), dtype=torch.long)) + 1e-3 * total.pow(2).mean()
                opt.zero_grad(); loss.backward(); opt.step(); sched.step()
            m = val.run(scorer(net, feats, cat, stage + 1))
            if m["AUC zelfde soort"] > best[0]:
                best = (m["AUC zelfde soort"], {k: v.clone() for k, v in net.state_dict().items()})
        net.load_state_dict(best[1])
        log(f"{time.time() - t0:.0f}s {'+'.join(ASPECTS[:stage + 1]):22s}", json.dumps(Bench(o, "test").run(scorer(net, feats, cat, stage + 1))), flush=True)
    torch.save(net.state_dict(), f"{out}/outfit.pt")
    return net


if __name__ == "__main__":
    root, out = sys.argv[1:3]
    torch.set_num_threads(4)
    o = Outfits(root)
    z = np.load(f"{out}/pv_feats.npz")
    feats = [torch.from_numpy(z[k]) for k in ("color", "pattern", "style")]
    train(o, feats, torch.from_numpy(np.maximum(o.cat, 0)).long(), out)
