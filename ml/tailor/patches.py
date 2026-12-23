"""Lapjes stof uit de echte oefenfoto's."""
import glob, os
import cv2, numpy as np
S = os.environ["CLOSETH_DATA"]; g = np.random.default_rng(0); out = []
for f in sorted(glob.glob(S + "/train/*.jpg")):
    a = cv2.imread(f); m = cv2.erode((cv2.imread(f[:-3] + "png", 0) > 200).astype(np.uint8), np.ones((5, 5), np.uint8))
    for _ in range(60):
        n = int(g.integers(60, 150)); y, x = g.integers(0, 512 - n, 2)
        if m[y:y + n, x:x + n].mean() > .995: out.append(cv2.resize(a[y:y + n, x:x + n], (96, 96), interpolation=cv2.INTER_AREA))
        if len(out) % 5 == 4: break
np.save("patches.npy", np.array(out)); print(len(out))
