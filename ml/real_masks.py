"""Maakt oefenmaskers voor echte telefoonfoto's, waar niemand het kledingstuk heeft omlijnd.

    python real_masks.py <datamap> <map met model.pt en cutout.pt>

Het uitknipmodel geeft een eerste schatting; GrabCut (kleurverdeling plus randen) scherpt
die aan. Alleen foto's waarop die twee het grotendeels eens zijn, doen mee. Schrijft
real_mask.npz met de foto-indexen en maskers. Daarna train_cutout.py opnieuw draaien.
"""
import sys
from multiprocessing import Pool

import cv2
import numpy as np
import torch
import torch.nn.functional as F

import train as T


def refine(job):
    img, z, inside = job
    cv2.setNumThreads(1); cv2.setRNGSeed(0)
    ok = inside > 127
    ys, xs = np.where(ok)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    im, p = img[y0:y1, x0:x1].copy(), z[y0:y1, x0:x1]
    first = p > 0.5
    share = first.mean()
    if not 0.06 < share < 0.85:
        return None
    # Zeker kleding: de kern van de schatting. Al het andere mag GrabCut zelf beslissen.
    r = max(3, int(np.sqrt(first.sum()) * 0.09))
    core = cv2.erode(first.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1)), borderValue=0) > 0
    gc = np.where(first, cv2.GC_PR_FGD, cv2.GC_PR_BGD).astype(np.uint8)
    gc[(p > 0.97) & core] = cv2.GC_FGD
    gc[p < 0.02] = cv2.GC_BGD
    if (gc == cv2.GC_FGD).sum() < 50 or (gc == cv2.GC_BGD).sum() < 50:
        return None
    try:
        cv2.grabCut(cv2.cvtColor(im, cv2.COLOR_RGB2LAB), gc, None, np.zeros((1, 65)), np.zeros((1, 65)), 4, cv2.GC_INIT_WITH_MASK)
    except cv2.error:
        return None
    m = ((gc == cv2.GC_FGD) | (gc == cv2.GC_PR_FGD)).astype(np.uint8)
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
    m = cv2.morphologyEx(cv2.morphologyEx(m, cv2.MORPH_OPEN, k), cv2.MORPH_CLOSE, k)
    n, lab, stat, _ = cv2.connectedComponentsWithStats(m)
    if n < 2:
        return None
    big = stat[1:, 4].max()
    m = np.isin(lab, [i for i in range(1, n) if stat[i, 4] > big / 4]).astype(np.uint8)
    # Kleine gaten zijn opdruk of knopen, geen achtergrond.
    n, lab, stat, _ = cv2.connectedComponentsWithStats(1 - m)
    for i in range(1, n):
        if stat[i, 4] < m.sum() * 0.02:
            m[lab == i] = 1
    agree = (m.astype(bool) & first).sum() / (m.astype(bool) | first).sum()
    if agree < 0.72:
        return None
    out = np.zeros(img.shape[:2], np.uint8); out[y0:y1, x0:x1] = m
    return out


@torch.no_grad()
def masks(model, cut, x, inside, src):
    from train_cutout import look
    z = F.interpolate(cut(look(model, T.plain(x, inside, src))), size=(T.SIZE, T.SIZE), mode="bilinear", align_corners=False).sigmoid()[:, 0].numpy()
    return z


if __name__ == "__main__":
    from train_cutout import Cutout
    root, run = sys.argv[1:3]
    torch.set_num_threads(4)
    data = T.Data(root)
    model = T.ClothingNet(False); model.load_state_dict(torch.load(f"{run}/model.pt")); model.eval()
    cut = Cutout(); cut.load_state_dict(torch.load(f"{run}/cutout.pt")); cut.eval()
    idx = np.where((data.meta["source"] == 2) & (data.meta["split"] != 2))[0]
    jobs = []
    for i in range(0, len(idx), 64):
        x, inside, y = data.load(idx[i:i + 64])
        z = masks(model, cut, x, inside, y["source"])
        jobs += [(data.img[j], z[k], data.mask[j]) for k, j in enumerate(idx[i:i + 64])]
    with Pool(4) as pool:
        out = pool.map(refine, jobs, chunksize=16)
    keep = [k for k, m in enumerate(out) if m is not None]
    np.savez_compressed(f"{run}/real_mask.npz", idx=idx[keep], mask=np.stack([out[k] for k in keep]))
    print(f"{len(keep)} van {len(idx)} telefoonfoto's hebben een bruikbaar masker")
