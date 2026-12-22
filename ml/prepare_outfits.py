"""Koppelt de Polyvore-outfits aan hun foto's en zet die om naar vierkante beelden.

    python prepare_outfits.py <datamap>

<datamap> bevat pvmeta/ (uitgepakte polyvore.tar.gz) en pv/*.parquet (Marqo/polyvore).
"""
import glob, io, json, sys
from collections import Counter
from multiprocessing import Pool

import numpy as np
import pyarrow.parquet as pq
from PIL import Image

sys.argv = [sys.argv[0], sys.argv[1], ""]
from prepare import SIZE, square  # noqa: E402

DATA = sys.argv[1]


def convert(job):
    path, group = job
    out = []
    for r in pq.ParquetFile(path).read_row_group(group, columns=["image", "item_ID", "category"]).to_pylist():
        im, mask = square(Image.open(io.BytesIO(r["image"]["bytes"])), "white")
        # Kledingstuk op neutraal grijs, zoals de herkenner losse stukken ziet.
        im[mask == 0] = 209
        out.append((r["item_ID"], r["category"], im))
    return out


if __name__ == "__main__":
    jobs = [(p, g) for p in sorted(glob.glob(f"{DATA}/pv/*.parquet")) for g in range(pq.ParquetFile(p).num_row_groups)]
    ids, cats = [], []
    with Pool(2) as pool, open(f"{DATA}/pv_img.bin", "wb") as f:
        for part in pool.imap(convert, jobs):
            for i, c, im in part:
                ids.append(i); cats.append(c); f.write(im.tobytes())
    index = {i: n for n, i in enumerate(ids)}
    outfits = {}
    for split in ("train", "valid", "test"):
        sets = json.load(open(f"{DATA}/pvmeta/{split}_no_dup.json"))
        outfits[split] = [{"id": s["set_id"], "likes": s["likes"], "name": s["name"],
                           "items": [index.get(f"{s['set_id']}_{x['index']}", -1) for x in s["items"]]} for s in sets]
        n = [i for o in outfits[split] for i in o["items"]]
        print(split, len(sets), "outfits; stukken met foto:", sum(i >= 0 for i in n), "van", len(n))
    json.dump({"ids": ids, "category": cats, "outfits": outfits}, open(f"{DATA}/pv.json", "w"))
    print(len(ids), Counter(cats).most_common(400))
