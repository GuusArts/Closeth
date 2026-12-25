"""Schrijft het puntennetwerk weg als kleine 8-bits tekst (BatchNorm in de gewichten gevouwen).

    python export.py c.pt ../../tailor/src/net.json ../../supabase/functions/_shared/cnn/points_weights.ts

Het tweede bestand is voor de 3D-kleermaker, het derde voor recht hangen op de server.
"""
import sys, json, base64, numpy as np, torch
from net import *; from garments import NAMES
net = Net(); net.load_state_dict(torch.load(sys.argv[1])); net.eval(); conv, Q, Fl = [], [], []
def put(w, b, meta):
    o = w.shape[0]; w = w.reshape(o, -1); s = np.maximum(np.abs(w).max(1) / 127, 1e-9); Q.append(np.round(w / s[:, None]).clip(-127, 127).astype(np.int8)); Fl.append(np.concatenate([s, b]).astype(np.float32)); conv.append(meta)
def cb(m):
    c, n = m[0], m[1]; f = (n.weight / torch.sqrt(n.running_var + n.eps)).detach(); put((c.weight.detach() * f[:, None, None, None]).numpy(), (n.bias - n.running_mean * f).detach().numpy(), [c.in_channels, c.out_channels, c.kernel_size[0], c.stride[0], c.groups, int(len(m) > 2)])
def bl(s):
    for b in s: cb(b.a); cb(b.b)
def lin(l): put(l.weight.detach().numpy(), l.bias.detach().numpy(), [l.in_features, l.out_features, 1, 1, 1, 0])
cb(net.stem); bl(net.e1); cb(net.d1); bl(net.e2); cb(net.d2); bl(net.e3); cb(net.d3); bl(net.e4); lin(net.glob); lin(net.fam); cb(net.u3); bl([net.m3]); cb(net.u2); cb(net.k2); bl([net.m2]); cb(net.u1); cb(net.k1); bl([net.m1]); put(net.out.weight.detach().numpy(), net.out.bias.detach().numpy(), [28, len(NAMES) + 4, 1, 1, 1, 0])
W = dict(names=NAMES, conv=conv, q=base64.b64encode(np.concatenate([q.ravel() for q in Q]).tobytes()).decode(), f=base64.b64encode(np.concatenate(Fl).tobytes()).decode()); open(sys.argv[2], "w").write(json.dumps(W)); print(len(W["q"]) // 1024, "KB")
if len(sys.argv) > 3:
    open(sys.argv[3], "w").write("// Gemaakt door ml/tailor/export.py; niet met de hand aanpassen.\n"
        f"export const POINTS_NAMES: string[] = {json.dumps(W['names'])};\n// [in, uit, kern, stap, groepen, relu]\nexport const POINTS_CONV: number[][] = {json.dumps(W['conv'])};\n"
        f"export const POINTS_INT8 = \"{W['q']}\";\nexport const POINTS_FLOATS = \"{W['f']}\";\n")
