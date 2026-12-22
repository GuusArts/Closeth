"""Zet het getrainde model om naar supabase/functions/_shared/cnn/weights.ts.

    python export.py <map met model.pt> [--fixture <datamap>]

BatchNorm wordt in de convoluties opgenomen en gewichten worden per kanaal naar
8 bits afgerond. De rekenkern in cnn/net.ts voert precies deze lagenlijst uit.
"""
import argparse, base64, json, pathlib

import numpy as np
import torch

import labels as L
from train import INPUT, ClothingNet

OUT = pathlib.Path(__file__).parent.parent / "supabase/functions/_shared/cnn/weights.ts"


class Packer:
    def __init__(self):
        self.q, self.f, self.nq, self.nf = [], [], 0, 0

    def weight(self, w):
        """8 bits per kanaal: gewicht = geheel getal * schaal[kanaal]."""
        w = w.detach().numpy().astype(np.float32).reshape(len(w), -1)
        scale = np.maximum(np.abs(w).max(1), 1e-12) / 127
        ref = [self.nq, w.size, self.floats(scale)]
        self.q.append(np.round(w / scale[:, None]).astype(np.int8).ravel()); self.nq += w.size
        return ref

    def floats(self, v):
        v = np.asarray(v, np.float32).ravel()
        self.f.append(v); self.nf += v.size
        return self.nf - v.size


TAPS = {1: 0, 3: 1, 6: 2, 12: 3, 16: 4}  # tussenresultaten waar het uitknipdeel mee werkt


def build(model, cut=None):
    p, layers = Packer(), []

    def conv(seq):
        c, bn = seq[0], seq[1]
        act = {"Hardswish": "hs", "ReLU": "re"}.get(type(seq[2]).__name__, "") if len(seq) > 2 else ""
        std = torch.sqrt(bn.running_var + bn.eps)
        w = c.weight * (bn.weight / std).view(-1, 1, 1, 1)
        b = bn.bias - bn.running_mean * bn.weight / std
        return {"op": "conv", "in": c.in_channels, "out": c.out_channels, "k": c.kernel_size[0], "s": c.stride[0],
                "dw": c.groups > 1, "act": act, "w": p.weight(w), "b": p.floats(b.detach())}

    def dense(m, act=""):
        return {"in": m.weight.shape[1], "out": m.weight.shape[0], "act": act, "w": p.weight(m.weight), "b": p.floats(m.bias.detach())}

    for i, block in enumerate(model.features):
        if hasattr(block, "block"):
            layers.append({"op": "push", "res": bool(block.use_res_connect)})
            for part in block.block:
                if hasattr(part, "fc1"):
                    layers.append({"op": "se", "a": dense(part.fc1, "re"), "b": dense(part.fc2)})
                else:
                    layers.append(conv(part))
            layers.append({"op": "pop", "res": bool(block.use_res_connect)})
        else:
            layers.append(conv(block))
        if cut is not None and i in TAPS:
            layers.append({"op": "tap"})
    decoder = None
    if cut is not None:
        plain = lambda c: {"op": "conv", "in": c.in_channels, "out": c.out_channels, "k": 1, "s": 1, "dw": False, "act": "",
                           "w": p.weight(c.weight), "b": p.floats(c.bias.detach())}
        decoder = {"side": [plain(c) for c in cut.side], "mix": [[conv(m[0]), conv(m[1])] for m in cut.mix], "last": plain(cut.last)}
    layers += [{"op": "pool"}, {"op": "fc", **dense(model.neck[0], "hs")}, {"op": "fc", **dense(model.out)}]
    return layers, decoder, np.concatenate(p.q), np.concatenate(p.f)


def quantized(model):
    """Zelfde model met afgeronde gewichten, om het nauwkeurigheidsverlies te meten."""
    for m in model.modules():
        if isinstance(m, (torch.nn.Conv2d, torch.nn.Linear)):
            w = m.weight.data.flatten(1)
            s = w.abs().amax(1, keepdim=True).clamp(min=1e-12) / 127
            m.weight.data = ((w / s).round() * s).view_as(m.weight)
    return model


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("run")
    a = ap.parse_args()
    model = ClothingNet(pretrained=False)
    model.load_state_dict(torch.load(f"{a.run}/model.pt"))
    model.eval()
    cut = None
    if pathlib.Path(f"{a.run}/cutout.pt").exists():
        from train_cutout import Cutout
        cut = Cutout(); cut.load_state_dict(torch.load(f"{a.run}/cutout.pt")); cut.eval()
    layers, decoder, q, f = build(model, cut)
    spec = {"input": INPUT, "types": L.TYPES, "colors": L.COLORS, "patterns": L.PATTERNS, "materials": L.MATERIALS, "layers": layers, "decoder": decoder}
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(
        "// Gegenereerd door ml/export.py. Niet met de hand aanpassen.\n"
        f"export const SPEC = {json.dumps(json.dumps(spec))};\n"
        f"export const WEIGHTS_INT8 = \"{base64.b64encode(q.tobytes()).decode()}\";\n"
        f"export const FLOATS = \"{base64.b64encode(f.tobytes()).decode()}\";\n")
    print(f"{OUT} {OUT.stat().st_size / 1e6:.1f} MB, {q.size / 1e6:.2f}M gewichten")
