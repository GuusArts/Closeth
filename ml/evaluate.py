"""Meet het afgeronde (8-bits) model op de testset en laat zien welke zekerheidsgrens wat oplevert.

    python evaluate.py <map met model.pt> <datamap> [--rounds]
"""
import argparse, json

import numpy as np
import torch

import labels as L
from export import quantized
from train import CAT_IDX, CATS, ClothingNet, Data, metrics, predict, split_out

NAMES = ["secondhand", "product", "telefoon", "negatief"]


def table(name, conf, good):
    print(f"\n{name}: grens -> aandeel dat we invullen / daarvan goed")
    for t in (0, 0.3, 0.4, 0.5, 0.6, 0.65, 0.7, 0.8, 0.9):
        k = conf >= t
        if k.sum() > 20:
            print(f"  {t:.2f}  {k.mean():6.1%}  {good[k].mean():6.1%}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("run"); ap.add_argument("data")
    a = ap.parse_args()
    data = Data(a.data)
    sd = torch.load(f"{a.run}/model.pt")
    model = ClothingNet(False); model.load_state_dict(sd)
    model.to(memory_format=torch.channels_last)
    val, test = (np.where(data.meta["split"] == s)[0] for s in (1, 2))
    phone = test[data.meta["source"][test] == 2]
    print("32-bits, telefoonfoto's:", json.dumps(metrics(predict(model, data, phone), data, phone)))
    quantized(model)
    z = predict(model, data, test)
    print("8-bits, hele testset:", json.dumps(metrics(z, data, test)))

    # Grenzen kiezen we op de validatieset, niet op de testset.
    zv, m = predict(model, data, val), data.meta
    t, c, p, mat = split_out(zv)
    src, allowed = m["source"][val], torch.from_numpy(m["allowed"][val])
    prob = t.softmax(1)
    cat = torch.zeros(len(t), len(CATS)).index_add_(1, CAT_IDX, prob)
    okcat = (torch.zeros(len(t), len(CATS)).index_add_(1, CAT_IDX, allowed.float()) > 0)
    r = np.arange(len(val)); ph = src == 2
    table("Categorie (telefoon)", cat.max(1).values.numpy()[ph], okcat[r, cat.argmax(1)].numpy()[ph])
    table("Type (telefoon)", prob.max(1).values.numpy()[ph], allowed[r, prob.argmax(1)].numpy()[ph])
    table("Type (secondhand)", prob.max(1).values.numpy()[src == 0], allowed[r, prob.argmax(1)].numpy()[src == 0])
    k = m["color"][val][:, 0] >= 0
    table("Hoofdkleur", c.sigmoid().max(1).values.numpy()[k], m["color"][val][r, c.argmax(1).numpy()][k] == 1)
    for name, zz in (("pattern", p), ("material", mat)):
        k = m[name][val] >= 0
        table(name, zz.softmax(1).max(1).values.numpy()[k], zz.argmax(1).numpy()[k] == m[name][val][k])
    none = prob[:, L.TYPES.index("geen_kleding")].numpy()
    print("\nGeen kleding: grens -> onterecht geweigerd (telefoon) / terecht geweigerd (negatief)")
    for t in (0.5, 0.7, 0.85, 0.95):
        print(f"  {t:.2f}  {(none[ph] > t).mean():6.1%}  {(none[src == 3] > t).mean():6.1%}")

    t = split_out(z)[0]
    ph = m["source"][test] == 2
    al = torch.from_numpy(m["allowed"][test])
    print("\nTelefoonfoto's in de testset, per label:")
    for group in {tuple(np.where(x)[0]) for x in m["allowed"][test][ph]}:
        k = ph & (m["allowed"][test] == al.new_tensor([i in group for i in range(len(L.TYPES))]).numpy()).all(1)
        wrong = [L.TYPES[i] for i in t.argmax(1).numpy()[k] if i not in group]
        top = max(set(wrong), key=wrong.count) if wrong else "-"
        print(f"  {'/'.join(L.TYPES[i] for i in group):45s} n={k.sum():4d}  goed {1 - len(wrong) / k.sum():5.1%}  vaakste fout: {top}")
