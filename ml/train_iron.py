"""Leert kleding strijken: voorspelt per beeldpunt hoeveel licht of donkerder een kreukel het maakt.

    python iron_data.py <datamap> <map>/val.bin 240 2 9
    python iron_data.py <datamap> <map>/train.bin 5000 0 1
    python train_iron.py <map> [minuten]        -> <map>/iron.pt en ../supabase/functions/_shared/cnn/iron_weights.ts

Invoer: het uitgeknipte stuk op 256 x 256 (rood, groen, blauw, masker). Uitvoer: 128 x 128
(logaritmisch). Delen door e^uitvoer haalt de kreukels eruit en laat de opdruk staan.
"""
import base64, json, pathlib, sys, time

import numpy as np
import torch
import torch.nn.functional as F
import torchvision

SIDE = 256
CH = [16, 32, 64, 96, 128]
WIDTH = 32


def block(a, b, k, s=1, dw=False):
    return torchvision.ops.Conv2dNormActivation(a, b, k, stride=s, groups=a if dw else 1, activation_layer=torch.nn.Hardswish)


class Iron(torch.nn.Module):
    """Zelfde bouwstenen als het uitknipdeel, zodat de rekenkern in net.ts het kan draaien."""

    def __init__(self):
        super().__init__()
        self.first = block(4, CH[0], 3, 2)  # 128
        # Steeds: verkleinen, en dan nog een keer kijken op die grootte.
        self.down = torch.nn.ModuleList([torch.nn.Sequential(block(a, a, 5, 2, True), block(a, b, 1), block(b, b, 5, 1, True), block(b, b, 1))
                                         for a, b in zip(CH, CH[1:])])
        self.side = torch.nn.ModuleList([torch.nn.Conv2d(c, WIDTH, 1) for c in CH])
        self.mix = torch.nn.ModuleList([torch.nn.Sequential(block(WIDTH, WIDTH, 5, 1, True), block(WIDTH, WIDTH, 1)) for _ in CH[1:]])
        self.last = torch.nn.Conv2d(WIDTH, 1, 1)

    def forward(self, x):
        taps = [self.first(x * 2 - 1)]
        for d in self.down: taps.append(d(taps[-1]))
        y = self.side[-1](taps[-1])
        for k in range(len(CH) - 2, -1, -1):
            y = self.mix[k](F.interpolate(y, scale_factor=2, mode="nearest") + self.side[k](taps[k]))
        return self.last(y) * 0.2


def load(path):
    return np.memmap(path, np.uint8, "r")[: pathlib.Path(path).stat().st_size // (5 * SIDE * SIDE) * 5 * SIDE * SIDE].reshape(-1, 5, SIDE, SIDE)


def batch(d, idx, train=False):
    b = torch.from_numpy(np.ascontiguousarray(d[np.sort(idx)])).float()
    x, s = b[:, :4] / 255, (b[:, 4:] - 128) / 80
    if train:
        if np.random.random() < .5: x, s = x.flip(3), s.flip(3)
        if np.random.random() < .3: x, s = x.flip(2), s.flip(2)
        x = torch.cat([x[:, torch.randperm(3)], x[:, 3:]], 1)  # andere kleuren, zelfde kreukels
    m = F.avg_pool2d(x[:, 3:], 2)
    return x, F.avg_pool2d(s, 2), (m > .9).float()


def error(p, s, m):
    """Fout zonder het gemiddelde: even licht of donker over het hele stuk is geen kreukel."""
    n = m.sum((1, 2, 3), keepdim=True).clamp(min=1)
    d = p - s
    d = (d - (d * m).sum((1, 2, 3), keepdim=True) / n) * m
    slope = lambda t, a: (t.narrow(a, 1, t.shape[a] - 1) - t.narrow(a, 0, t.shape[a] - 1))
    edge = lambda a: (slope(d, a).abs() * m.narrow(a, 1, m.shape[a] - 1)).sum() / m.sum()
    return (d.abs()).sum() / m.sum(), edge(2) + edge(3)


def export(net, out):
    from export import Packer
    p = Packer()

    def conv(seq):
        c, bn = seq[0], seq[1]
        std = torch.sqrt(bn.running_var + bn.eps)
        return {"in": c.in_channels, "out": c.out_channels, "k": c.kernel_size[0], "s": c.stride[0], "dw": c.groups > 1, "act": "hs",
                "w": p.weight(c.weight * (bn.weight / std).view(-1, 1, 1, 1)), "b": p.floats((bn.bias - bn.running_mean * bn.weight / std).detach())}

    plain = lambda c: {"in": c.in_channels, "out": c.out_channels, "k": 1, "s": 1, "dw": False, "act": "", "w": p.weight(c.weight), "b": p.floats(c.bias.detach())}
    spec = {"input": SIDE, "gain": 0.2, "first": conv(net.first), "down": [[conv(c) for c in d] for d in net.down],
            "side": [plain(c) for c in net.side], "mix": [[conv(c) for c in m] for m in net.mix], "last": plain(net.last)}
    b64 = lambda a: base64.b64encode(np.concatenate(a).tobytes()).decode()
    out.write_text("// Gegenereerd door ml/train_iron.py. Niet met de hand aanpassen.\n"
                   f"export const IRON_SPEC = {json.dumps(json.dumps(spec))};\nexport const IRON_INT8 = \"{b64(p.q)}\";\nexport const IRON_FLOATS = \"{b64(p.f)}\";\n")


if __name__ == "__main__":
    folder, minutes = pathlib.Path(sys.argv[1]), float(sys.argv[2]) if len(sys.argv) > 2 else 25
    torch.manual_seed(1); np.random.seed(1); torch.set_num_threads(int(sys.argv[3]) if len(sys.argv) > 3 else 4)
    data, val = load(folder / "train.bin"), load(folder / "val.bin")
    net = Iron().to(memory_format=torch.channels_last)
    print(f"{sum(p.numel() for p in net.parameters()) / 1e3:.0f} duizend gewichten, {len(data)} voorbeelden", flush=True)

    @torch.no_grad()
    def score():
        net.eval(); e, base = [], []
        for i in range(0, len(val), 24):
            x, s, m = batch(val, np.arange(i, min(i + 24, len(val))))
            e.append(error(net(x), s, m)[0].item()); base.append(error(s * 0, s, m)[0].item())
        net.train()
        return 1 - np.mean(e) / np.mean(base)

    opt = torch.optim.AdamW(net.parameters(), 4e-3, weight_decay=1e-4)
    t0, n, total = time.time(), 0, minutes * 60
    while (used := time.time() - t0) < total:
        lr = 4e-3 * min(1, (n + 1) / 100) * (.5 + .5 * np.cos(np.pi * used / total)) + 1e-5
        for g in opt.param_groups: g["lr"] = lr
        x, s, m = batch(data, np.random.choice(len(data), 16, replace=False), True)
        a, b = error(net(x.to(memory_format=torch.channels_last)), s, m)
        opt.zero_grad(); (a + 2 * b).backward(); opt.step(); n += 1
        if n % 200 == 0:
            print(f"stap {n}, {used / 60:.0f} min, verlies {a.item():.4f}, kreukels weg op testset: {score():.0%}", flush=True)
            torch.save(net.state_dict(), folder / "iron.pt")
    print(f"klaar: {score():.0%} van de kreukels weg op kleding van andere mensen", flush=True)
    torch.save(net.state_dict(), folder / "iron.pt")
    net.eval(); export(net, pathlib.Path(__file__).parent.parent / "supabase/functions/_shared/cnn/iron_weights.ts")
