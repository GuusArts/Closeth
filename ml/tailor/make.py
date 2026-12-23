import sys, numpy as np, cv2
from multiprocessing import Pool
from garments import *
cv2.setNumThreads(1)
N, B = int(sys.argv[1]), 500
def job(i):
    g = np.random.default_rng(1000 + i); P = np.load("patches.npy", mmap_mode="r"); X, Y, Z = zip(*[sample(g, P) for _ in range(B)]); return i, np.stack(X), np.stack(Y), np.stack(Z)
if __name__ == "__main__":
    X = np.lib.format.open_memmap("syn_x.npy", "w+", np.uint8, (N, 128, 128, 4)); Z = np.lib.format.open_memmap("syn_z.npy", "w+", np.int8, (N, 128, 128)); Y = np.zeros((N, len(NAMES), 2), np.float32)
    with Pool(4) as p:
        for k, (i, x, y, z) in enumerate(p.imap_unordered(job, range(N // B))): X[i * B:(i + 1) * B] = x; Y[i * B:(i + 1) * B] = y; Z[i * B:(i + 1) * B] = z; print(k, flush=True)
    X.flush(); Z.flush(); np.save("syn_y.npy", Y)
