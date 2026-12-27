"""Leert per beeldpunt welk soort kleding daar zit: broek, sok, schoen, jas.

    python part_views.py <map met Fashionpedia> <soorten>
    python part_views.py <map met Fashionpedia> <soorten> 6500 klein   (en daarna: 5000 voet, 13000 meer 9000)
    python train_kinds.py <maskers>,<gedragen> <soorten> <datamap> <uitvoermap> [minuten] [threads] [verder]

Op een foto van een schoen aan je voet zitten ook je broek en je sok. Het uitknipnetwerk (distill.py) ziet dat als een
stuk. Dit netwerk houdt ze uit elkaar; het uitknipnetwerk zelf verandert niet.

Een MobileNetV3 die op ImageNet geleerd heeft, kent vormen het best (beter dan de lagen van de herkenner of het
uitknipnetwerk). De eerste lagen blijven bevroren: wat die zien rekenen we een keer uit en bewaren we. Daarna leren
alleen de laatste lagen en het opbouwdeel, en dat gaat op een gewone processor in een half uur.

Met "verder" begint het bij <uitvoermap>/kinds.pt. Nodig naast de foto's: <maskers>/soort.json en <gedragen>/soort.json,
met per foto het nummer uit PARTS.
Schrijft <uitvoermap>/kinds.pt en ../supabase/functions/_shared/cnn/kinds_weights.ts.
"""
import base64, copy, json, pathlib, shutil, sys, time
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import torch
import torch.nn.functional as F
import torchvision
from PIL import Image

import labels as L
import train as T
from part_views import PARTS

INPUT, OUT, SKIP, WIDTH = 320, 80, 255, 64
FROZEN = 13                      # deze lagen leren niet mee
TAPS = {3: 24, 6: 40, 12: 112}   # wat we ervan bewaren: laag en aantal kanalen
OF = {"top": 1, "outerwear": 2, "dress": 3, "bottom": 4, "shoes": 5, "accessory": 9, "none": 0}
WEIGHT = torch.tensor([.6, 1, 1.3, 1.2, 1, 1.5, 2, 1.6, 1.6, 1])


class Kinds(torch.nn.Module):
    def __init__(self, pretrained=False):
        super().__init__()
        act, block = torch.nn.Hardswish, torchvision.ops.Conv2dNormActivation
        self.features = T.ClothingNet(pretrained).features
        self.side = torch.nn.ModuleList([torch.nn.Conv2d(c, WIDTH, 1) for c in (*TAPS.values(), 960)])
        self.mix = torch.nn.ModuleList([torch.nn.Sequential(block(WIDTH, WIDTH, k, groups=WIDTH, activation_layer=act), block(WIDTH, WIDTH, 1, activation_layer=act)) for k in (3, 3, 5, 5)])
        self.last = torch.nn.Conv2d(WIDTH, len(PARTS), 1)
        self.drop = torch.nn.Dropout2d(.1)

    @torch.no_grad()
    def early(self, x):
        x, out = (x - T.MEAN) / T.STD, []
        for i, f in enumerate(self.features[:FROZEN]):
            x = f(x)
            if i in TAPS: out.append(x)
        return out

    def late(self, taps):
        x = taps[-1]
        for f in self.features[FROZEN:]: x = f(x)
        x = self.mix[3](self.drop(self.side[3](x)))
        for k in (2, 1, 0): x = self.mix[k](F.interpolate(x, scale_factor=2, mode="nearest") + self.side[k](taps[k]))
        return self.last(x)  # 80 x 80

    def forward(self, x):
        return self.late(self.early(x))


def export(net, out):
    from export import build
    import export as E
    holder = T.ClothingNet(False); holder.features = net.features; E.TAPS = {**{i: k for k, i in enumerate(TAPS)}, 16: 3}
    layers, decoder, q, f = build(holder.eval(), net.eval())
    stop = next(i for i, l in enumerate(layers) if l["op"] == "pool")
    last = max(l["w"][0] + l["w"][1] for l in [*decoder["side"], *sum(decoder["mix"], []), decoder["last"]])
    spec = {"input": INPUT, "layers": layers[:stop], "decoder": decoder}
    out.write_text("// Gegenereerd door ml/train_kinds.py. Niet met de hand aanpassen.\n"
                   f"export const KINDS_SPEC = {json.dumps(json.dumps(spec))};\n"
                   f"export const KINDS_INT8 = \"{base64.b64encode(q[:last].tobytes()).decode()}\";\n"
                   f"export const KINDS_FLOATS = \"{base64.b64encode(f[:decoder['last']['b'] + len(PARTS)].tobytes()).decode()}\";\n")


def kind_of(allowed):
    """Het nummer uit PARTS bij de toegestane typen van een los stuk."""
    t = L.TYPES[int(np.argmax(allowed))]
    return {"tas": 7, "pet": 8}.get(t, OF[L.CATEGORY_OF[t]])


def pair(jpg, png=None):
    """Een foto en zijn soorten, allebei 320 breed en samengeperst tot een vierkant."""
    a = Image.open(jpg).convert("RGB").resize((INPUT, INPUT), Image.BICUBIC); b = Image.open(png or jpg.with_suffix(".png")).convert("L").resize((INPUT, INPUT), Image.NEAREST)
    return np.concatenate([np.asarray(a).transpose(2, 0, 1), np.asarray(b)[None]])


def square(jpg):
    """Zoals de app kijkt: aangevuld tot een vierkant in plaats van samengeperst."""
    a, b = Image.open(jpg).convert("RGB"), Image.open(jpg.with_suffix(".png")); k = INPUT / max(a.size); s = (max(1, round(a.width * k)), max(1, round(a.height * k))); at = ((INPUT - s[0]) // 2, (INPUT - s[1]) // 2)
    x, y = Image.new("RGB", (INPUT, INPUT), (124, 116, 104)), Image.new("L", (INPUT, INPUT)); x.paste(a.resize(s, Image.BICUBIC), at); y.paste(b.resize(s, Image.NEAREST), at)
    return np.concatenate([np.asarray(x).transpose(2, 0, 1), np.asarray(y)[None]])


def shake(b, g, wild=None):
    """Andere stand, uitsnede, belichting en kleur; de soorten gaan mee. wild: deze mogen alle kanten op staan, zoals een voet die je zelf fotografeert."""
    n = len(b); r = lambda lo, hi: torch.rand(n, generator=g) * (hi - lo) + lo; v = lambda lo, hi: r(lo, hi).view(-1, 1, 1, 1)
    ang, zoom, flip = r(-.35, .35), r(.6, 1.2), torch.where(torch.rand(n, generator=g) < .5, -1., 1.); ang = ang + torch.where(torch.rand(n, generator=g) < .07, np.pi / 2, 0.)
    if wild is not None: ang = torch.where(wild & (torch.rand(n, generator=g) < .35), r(-np.pi, np.pi), ang)
    th = torch.stack([torch.stack([ang.cos() * zoom * flip, -ang.sin() * zoom, r(-.2, .2)], 1), torch.stack([ang.sin() * zoom * flip, ang.cos() * zoom, r(-.2, .2)], 1)], 1)
    x = F.grid_sample(b[:, :3].float() / 255, F.affine_grid(th, (n, 3, INPUT, INPUT), align_corners=False), align_corners=False, padding_mode="border")
    l = F.grid_sample(b[:, 3:].float(), F.affine_grid(th, (n, 1, OUT, OUT), align_corners=False), mode="nearest", align_corners=False, padding_mode="border").byte()[:, 0]
    x = x * (1 + torch.randn(n, 3, 1, 1, generator=g) * .07); m = x.mean((1, 2, 3), keepdim=True)
    return ((x - m) * v(.65, 1.25) + m * v(.6, 1.3) + torch.randn(x.shape, generator=g) * .01).clamp(0, 1), l


if __name__ == "__main__":
    masks, fp, root, run = sys.argv[1].split(","), *sys.argv[2:5]; minutes = float(sys.argv[5]) if len(sys.argv) > 5 else 25
    torch.set_num_threads(int(sys.argv[6]) if len(sys.argv) > 6 else 4); pool = ThreadPoolExecutor(3)
    torch.manual_seed(7); np.random.seed(7); g = torch.Generator().manual_seed(7); t0 = time.time(); more = sys.argv[-1] == "verder"
    net = Kinds(not more).eval()
    if more:
        first = pathlib.Path(run, "kinds.pt.voor")
        if not pathlib.Path(run, "stand.pt").exists(): shutil.copy(f"{run}/kinds.pt", first)
        net.load_state_dict(torch.load(first))
    net = net.to(memory_format=torch.channels_last)
    data = T.Data(root); m = data.meta; kinds = np.array([kind_of(a) for a in m["allowed"]]); room = [p for p in sorted(pathlib.Path(masks[0], "train").glob("*.jpg"))]
    files = {s: sorted(pathlib.Path(fp, s).glob("*.jpg")) for s in ("train", "test", "klein", "kleintest", "voet", "voettest", "meer")}

    def loose(folder, k, skip):
        """Een los stuk met een masker: het soort is overal hetzelfde, erbuiten weten we het soms niet."""
        def one(p):
            b = pair(p); b[3] = np.where(b[3] > 127, k[p.stem], skip); return b
        return [(one, p) for p in sorted(pathlib.Path(folder).glob("*.jpg")) if p.stem in k]

    def pasted(i):
        """Een of twee losse stukken op de vloer of het bed van een echte foto."""
        r = np.random.default_rng(int(i[0])); bed = pair(room[r.integers(len(room))]); free = [(y, x) for y in range(0, 241, 40) for x in range(0, 241, 40) if bed[3, y:y + 80, x:x + 80].max() < 30]
        y, x = free[r.integers(len(free))] if free else (0, 0); p = bed[:3, y:y + 80, x:x + 80]; p = np.concatenate([p, p[:, :, ::-1]], 2); p = np.concatenate([p, p[:, ::-1]], 1)
        out = np.concatenate([np.stack([np.asarray(Image.fromarray(c).resize((INPUT, INPUT), Image.BILINEAR)) for c in p]), np.zeros((1, INPUT, INPUT), np.uint8)])
        for n, j in enumerate(i):
            s = INPUT if len(i) == 1 else int(r.integers(170, 260)); a = np.asarray(Image.fromarray(data.img[j]).resize((s, s), Image.BICUBIC)).transpose(2, 0, 1); q = np.asarray(Image.fromarray(data.mask[j]).resize((s, s), Image.BILINEAR)).astype(np.float32) / 255
            y, x = (int(r.integers(0, INPUT - s + 1)), int(r.integers(0, INPUT - s + 1))); o = out[:, y:y + s, x:x + s]; o[:3] = o[:3] * (1 - q) + a * q; o[3] = np.where(q > .5, kinds[j], o[3])
        return out

    solid = np.where((m["split"] == 0) & (m["source"] <= 1) & (kinds > 0) & ((m["source"] == 0) | np.isin(kinds, [5, 7, 8, 9])))[0]
    solid = np.array([j for j in np.concatenate([np.random.permutation(solid[kinds[solid] == k])[:900] for k in range(1, 10)]) if m["source"][j] == 0 or data.mask[j].mean() < 140])  # een productfoto zonder echt masker staat helemaal aan
    close = files["klein"] + files["voet"]
    jobs = [(pair, p) for p in files["meer"] or files["train"]] * (1 if more else 2) + [(pair, p) for p in close] * (1 if files["voet"] else 2)
    for f, skip in zip(masks, (0, SKIP)): jobs += loose(f"{f}/train", json.load(open(f"{f}/soort.json")), skip) * 2
    jobs += [(pasted, [j]) for j in solid[::3]] + [(pasted, list(np.random.choice(solid, 2))) for _ in range(1500)]
    tests = [loose(f"{f}/test", json.load(open(f"{f}/soort.json")), 0) for f in masks]
    print(len(jobs), "oefenbeelden, losse stukken:", {PARTS[k]: int((kinds[solid] == k).sum()) for k in range(1, 10)}, flush=True)

    # Een keer kijken met de bevroren lagen, afgerond op 8 bits.
    side = {3: 80, 6: 40, 12: 20}; keep = [np.empty((len(jobs), c, side[i], side[i]), np.uint8) for i, c in TAPS.items()]; marks = np.empty((len(jobs), OUT, OUT), np.uint8)
    order = np.random.permutation(len(jobs)); jobs = [jobs[i] for i in order]; scale = None; step = 32
    fetch = lambda js: torch.from_numpy(np.stack(list(pool.map(lambda j: j[0](j[1]), js))))
    ahead = ThreadPoolExecutor(1); nxt = ahead.submit(fetch, jobs[:step])
    for i in range(0, len(jobs), step):
        b = nxt.result(); nxt = ahead.submit(fetch, jobs[i + step:i + 2 * step]) if i + step < len(jobs) else None
        x, l = shake(b, g, torch.tensor([j[0] is pair and j[1].parent.name in ("klein", "voet") for j in jobs[i:i + step]])); marks[i:i + len(b)] = l.numpy(); taps = net.early(x.contiguous(memory_format=torch.channels_last))
        if scale is None: scale = [(t.mean((0, 2, 3)).view(1, -1, 1, 1), t.std((0, 2, 3)).view(1, -1, 1, 1) * 10 / 255 + 1e-6) for t in taps]
        for k, (t, (mid, s)) in enumerate(zip(taps, scale)): keep[k][i:i + len(b)] = ((t - mid) / s + 127.5).round().clamp(0, 255).byte().numpy()
    print(f"bekeken in {time.time() - t0:.0f} s", flush=True)

    def score(net):
        net.eval(); right, told = [], []
        with torch.no_grad():
            for part in [p for p in ("test", "kleintest", "voettest") if files[p]]:
                hit, any_ = np.zeros(10), np.zeros(10)
                for i in range(0, len(files[part]), 20):
                    b = torch.from_numpy(np.stack(list(pool.map(square, files[part][i:i + 20])))); p = net(b[:, :3].float() / 255).argmax(1); y = b[:, 3, 2::4, 2::4]
                    for k in range(10): hit[k] += ((p == k) & (y == k)).sum(); any_[k] += ((p == k) | (y == k)).sum()
                told.append(f"{part}: " + " ".join(f"{n} {h / max(1, a):.0%}" for n, h, a in zip(PARTS, hit, any_)) + f", samen {np.mean(hit[1:9] / any_[1:9].clip(1)):.1%}")
            for js in tests:
                b = fetch(js); p = torch.cat([net(b[i:i + 20, :3].float() / 255).argmax(1) for i in range(0, len(b), 20)]); y = b[:, 3, 2::4, 2::4]
                right.append(np.mean([(p[i][y[i] > 0].bincount(minlength=10).argmax() == y[i].max()).item() for i in range(len(b))]))
        return " | ".join(told) + f" | losse stukken goed benoemd {right[0]:.0%}, gedragen {right[1]:.0%}"

    for p in net.features[:FROZEN].parameters(): p.requires_grad_(False)
    head = [p for q in (net.side, net.mix, net.last) for p in q.parameters()]
    opt = torch.optim.AdamW([{"params": net.features[FROZEN:].parameters(), "top": 2e-4 if more else 3e-4}, {"params": head, "top": 1.2e-3 if more else 2e-3}], weight_decay=.02)
    calm = copy.deepcopy(net)  # het lopend gemiddelde van de gewichten: minder grillig dan de laatste stand
    # Wordt de computer onderweg herstart, dan gaat dezelfde opdracht verder waar hij was.
    state, t0, n, tell, total, seen = pathlib.Path(run, "stand.pt"), time.time(), 0, 0, minutes * 60, []
    if state.exists():
        was = torch.load(state); net.load_state_dict(was["net"]); calm.load_state_dict(was["calm"]); opt.load_state_dict(was["opt"])
        n, tell, t0 = was["n"], was["used"], t0 - was["used"]; np.random.seed(n); print(f"verder vanaf {tell / 60:.0f} min", flush=True)
    elif more: print("vooraf:", score(net), flush=True); t0 = time.time()
    while (used := time.time() - t0) < total:
        for p in opt.param_groups: p["lr"] = p["top"] * min(1, (n + 1) / 100) * (.5 + .5 * np.cos(np.pi * used / total)) + 1e-6
        i = np.sort(np.random.randint(0, len(jobs), 32)); taps = [(torch.from_numpy(k[i]).float() - 127.5) * s + mid for k, (mid, s) in zip(keep, scale)]; l = torch.from_numpy(marks[i]).long()
        if n % 2: taps, l = [t.flip(3) for t in taps], l.flip(2)
        taps = [t.contiguous(memory_format=torch.channels_last) for t in taps]
        net.train(); [q.eval() for q in net.features.modules() if isinstance(q, torch.nn.BatchNorm2d)]
        z = net.late(taps); on = l != SKIP; hot = F.one_hot(torch.where(on, l, 0), 10).permute(0, 3, 1, 2).float() * on[:, None]; q = z.softmax(1) * on[:, None]
        both, all_ = (q * hot).sum((0, 2, 3)), (q + hot).sum((0, 2, 3)); there = hot.sum((0, 2, 3)) > 60
        loss = F.cross_entropy(z, torch.where(on, l, -100), WEIGHT, label_smoothing=.03) + (1 - (2 * both + 1) / (all_ + 1))[there].mean()
        opt.zero_grad(); loss.backward(); torch.nn.utils.clip_grad_norm_(net.parameters(), 5); opt.step(); n += 1; seen.append(loss.item())
        with torch.no_grad():
            for a, b in zip(calm.parameters(), net.parameters()): a.lerp_(b, max(.004, 1 / (n + 1)))
            for a, b in zip(calm.buffers(), net.buffers()): a.copy_(b)
        if used - tell > 300:
            tell = used; print(f"stap {n}, {used / 60:.0f} min, verlies {np.mean(seen):.3f}, {score(calm)}", flush=True); seen = []; torch.save(calm.state_dict(), f"{run}/kinds.pt")
            torch.save({"net": net.state_dict(), "calm": calm.state_dict(), "opt": opt.state_dict(), "n": n, "used": used}, f"{state}.nieuw"); pathlib.Path(f"{state}.nieuw").replace(state)
    if more:  # een mengsel van voor en na de tweede ronde ziet het meest: de eerste kende losse stukken beter, de tweede voeten van dichtbij
        old = torch.load(f"{run}/kinds.pt.voor"); calm.load_state_dict({k: old[k] * .3 + v * .7 if v.is_floating_point() else v for k, v in calm.state_dict().items()})
    state.unlink(missing_ok=True); print("KLAAR:", n, "stappen,", score(calm), flush=True); torch.save(calm.state_dict(), f"{run}/kinds.pt")
    export(calm, pathlib.Path(__file__).parent.parent / "supabase/functions/_shared/cnn/kinds_weights.ts")
