"""Laat een groot, sterk uitknipmodel (BiRefNet lite, MIT-licentie) telefoonfoto's omlijnen.

    python teacher_masks.py <birefnet_lite.onnx> <map van clothing-dataset> <uitvoermap> [aantal]

Dat model is veel te zwaar voor de app (zo'n 9 seconden per foto), maar ons kleine model
kan van zijn maskers leren. Oefenfoto's gaan met vier tegelijk in een beeld, dat scheelt
driekwart van de tijd; mislukte of twijfelachtige maskers vallen af. Testfoto's (van mensen
die nooit in de training zitten) gaan een voor een, op volle scherpte.

Per foto: <uitvoermap>/<split>/<id>.jpg (512 x 512, met rand) en .png (masker; 0-255).
Kan onderbroken en hervat worden.
"""
import csv, pathlib, random, sys

import numpy as np
import onnxruntime as ort
from PIL import Image, ImageOps

import labels as L
from prepare import split_of

SIDE = 512
MEAN, STD = np.array([.485, .456, .406], np.float32), np.array([.229, .224, .225], np.float32)


def load(path):
    im = ImageOps.exif_transpose(Image.open(path)).convert("RGB")
    f = SIDE / max(im.size)
    return im, im.resize((round(im.width * f), round(im.height * f)), Image.LANCZOS)


def save(out, small, mask):
    """Foto en masker op een vierkant met rand; de rand is geen kleding."""
    at = ((SIDE - small.width) // 2, (SIDE - small.height) // 2)
    a = Image.new("RGB", (SIDE, SIDE), (124, 116, 104)); a.paste(small, at)
    m = Image.new("L", (SIDE, SIDE)); m.paste(mask.resize(small.size, Image.BILINEAR), at)
    m.save(f"{out}.png"); a.save(f"{out}.jpg", quality=92)


def good(z):
    share, doubt = (z > .5).mean(), ((z > .1) & (z < .9)).mean()
    return .05 < share < .9 and doubt < .02 + .05 * share


if __name__ == "__main__":
    onnx, src, dst = sys.argv[1:4]
    limit = int(sys.argv[4]) if len(sys.argv) > 4 else 10**9
    opt = ort.SessionOptions(); opt.intra_op_num_threads = 3; opt.enable_cpu_mem_arena = False; opt.enable_mem_pattern = False  # anders 12 GB
    net = ort.InferenceSession(onnx, opt); name = net.get_inputs()[0].name

    def run(im):
        z = net.run(None, {name: ((np.asarray(im, np.float32) / 255 - MEAN) / STD).transpose(2, 0, 1)[None]})[-1][0, 0]
        return 1 / (1 + np.exp(-z))

    rows = [r for r in csv.DictReader(open(f"{src}/images.csv")) if r["label"] in L.CLOTHING]
    random.seed(3); random.shuffle(rows)
    parts = {k: [r["image"] for r in rows if split_of("s" + r["sender_id"], val=0.12, test=0.30) in s] for k, s in (("test", (2,)), ("train", (0, 1)))}
    for p in parts: pathlib.Path(dst, p).mkdir(parents=True, exist_ok=True)
    image = lambda i: f"{src}/images/{i}.jpg"

    for i in parts["test"][:50]:
        out = f"{dst}/test/{i}"
        if pathlib.Path(out + ".jpg").exists(): continue
        try: big, small = load(image(i))
        except OSError: continue
        z = run(big.resize((1024, 1024), Image.BILINEAR))
        if good(z): save(out, small, Image.fromarray((z * 255).astype(np.uint8)))

    todo, kept = parts["train"][:limit], 0
    for b in range(0, len(todo), 4):
        group = [i for i in todo[b:b + 4] if not pathlib.Path(f"{dst}/train/{i}.jpg").exists()]
        if not group: continue
        canvas, ims = Image.new("RGB", (1024, 1024), (127, 127, 127)), []
        for i in group:
            try: _, small = load(image(i))
            except OSError: continue
            canvas.paste(small.resize((496, 496), Image.BILINEAR), (8 + len(ims) % 2 * 512, 8 + len(ims) // 2 * 512)); ims.append((i, small))
        z = run(canvas)
        for k, (i, small) in enumerate(ims):
            x, y = 8 + k % 2 * 512, 8 + k // 2 * 512; m = z[y:y + 496, x:x + 496]
            if good(m): save(f"{dst}/train/{i}", small, Image.fromarray((m * 255).astype(np.uint8))); kept += 1
        if b % 40 == 0: print(b + len(group), "bekeken,", kept, "bruikbaar", flush=True)
