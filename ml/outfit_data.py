"""Polyvore: welke stukken tellen mee, en de vaste test van Han e.a. (2017)."""
import json, re

import numpy as np

CATS = ["top", "bottom", "dress", "outerwear", "shoes", "accessory"]
RULES = [
    ("none", r"storage|napkin"),
    ("bottom", r"bootcut"),
    ("none", r"nail|makeup|hair|lip|eye(?!glass|wear)|bra\b|bras|bikini|swim|tech|sock|tights|pant(ies|y)|shapewear|robe|pajama|bags & cases|gift|key ring|money|grooming|wallpaper|lamps|shoe(s)? care"),
    ("dress", r"dress(es)?$|gowns|jumpsuit|romper"),
    ("shoes", r"boot|sneaker|sandal|pump|flats|loafer|oxford|\bshoes|flip flop|clogs|slipper"),
    ("outerwear", r"jacket|coat|blazer|outerwear|\bvests|suits"),
    ("bottom", r"jean|pants|skirt|shorts|legging"),
    ("top", r"\btops|blouse|t-shirt|tank|sweater|cardigan|sweatshirt|hoodie|tunic|shirts|polo|camisole"),
    ("accessory", r"earring|bag|necklace|bracelet|clutch|\brings|sunglass|hats|backpack|watch|scar(f|ves)|belts|jewelry|glove|eyeglass|\bties|charm|brooch"),
]


def category(name: str) -> int:
    n = name.lower()
    if n in ("men's dress shirts",): return CATS.index("top")
    if n in ("men's dress shoes",): return CATS.index("shoes")
    if n in ("men's dress pants",): return CATS.index("bottom")
    for cat, pattern in RULES:
        if re.search(pattern, n):
            return -1 if cat == "none" else CATS.index(cat)
    return -1


class Outfits:
    def __init__(self, root):
        d = json.load(open(f"{root}/pv.json"))
        self.ids, self.names = d["ids"], d["category"]
        self.cat = np.array([category(c) for c in self.names])
        self.men = np.array([c.startswith("Men's") for c in self.names])
        self.index = {i: n for n, i in enumerate(self.ids)}
        self.sets = {}
        for split, sets in d["outfits"].items():
            keep = []
            for s in sets:
                it = [i for i in s["items"] if i >= 0 and self.cat[i] >= 0]
                if len(it) >= 2:
                    keep.append(it[:9])
            self.sets[split] = keep
        self.root = root

    def _items(self, names):
        return [self.index[n] for n in names if n in self.index and self.cat[self.index[n]] >= 0]

    def compatibility(self):
        """Officiele test: echte outfits tegenover willekeurig bij elkaar geraapte stukken."""
        out = []
        for line in open(f"{self.root}/pvmeta/fashion_compatibility_prediction.txt"):
            y, *names = line.split()
            it = self._items(names)
            if len(it) >= 2:
                out.append((int(y), it[:9]))
        return out

    def fill_in_blank(self):
        """Officiele test: welk van vier stukken hoort in deze outfit?"""
        out = []
        for q in json.load(open(f"{self.root}/pvmeta/fill_in_blank_test.json")):
            ctx, ans = self._items(q["question"]), [self._items([a]) for a in q["answers"]]
            if len(ctx) >= 1 and all(ans):
                out.append((ctx[:8], [a[0] for a in ans]))
        return out


if __name__ == "__main__":
    import sys
    from collections import Counter
    o = Outfits(sys.argv[1])
    print(Counter(o.cat.tolist()), {k: len(v) for k, v in o.sets.items()}, "heren", int((o.men & (o.cat >= 0)).sum()))
    for c in range(6):
        print(CATS[c], Counter(n for n, k in zip(o.names, o.cat) if k == c).most_common(40)[::3])
    print("vervallen", Counter(n for n, k in zip(o.names, o.cat) if k < 0).most_common(25))
    print("compat", Counter(y for y, _ in o.compatibility()), "fitb", len(o.fill_in_blank()))
