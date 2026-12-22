"""Berekent voor elk Polyvore-stuk wat de herkenner ziet: kleuren, patroon en vingerafdruk.

    python features.py <map met model.pt> <datamap>      -> <map>/pv_feats.npz
"""
import sys

import numpy as np
import torch
import torch.nn.functional as F

from train import INPUT, MEAN, SIZE, STD, ClothingNet, split_out


@torch.no_grad()
def extract(model, img, idx, bs=128):
    model.eval(); color, pattern, style = [], [], []
    for i in range(0, len(idx), bs):
        x = torch.from_numpy(img[idx[i:i + bs]]).permute(0, 3, 1, 2).float() / 255
        x = (F.interpolate(x, size=(INPUT, INPUT), mode="bilinear", align_corners=False, antialias=True) - MEAN) / STD
        f = model.embed(x.to(memory_format=torch.channels_last))
        _, c, p, _ = split_out(model.out(f))
        color.append(c.sigmoid()); pattern.append(p.softmax(1)); style.append(F.normalize(f, dim=1) * 8)
    return [torch.cat(v).numpy().astype(np.float32) for v in (color, pattern, style)]


if __name__ == "__main__":
    from outfit_data import Outfits
    run, root = sys.argv[1:3]
    torch.set_num_threads(4)
    o = Outfits(root)
    img = np.memmap(f"{root}/pv_img.bin", np.uint8, "r").reshape(-1, SIZE, SIZE, 3)
    model = ClothingNet(False); model.load_state_dict(torch.load(f"{run}/model.pt")); model.to(memory_format=torch.channels_last)
    use = np.where(o.cat >= 0)[0]
    out = [np.zeros((len(o.cat), d), np.float32) for d in (13, 8, 512)]
    for full, part in zip(out, extract(model, img, use)):
        full[use] = part
    np.savez(f"{run}/pv_feats.npz", color=out[0], pattern=out[1], style=out[2])
