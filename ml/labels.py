"""Alle klassen van het model en de vertaling van datasetlabels daarnaar.

Sommige datasets labelen grover dan wij ("Shoes", "Pants"). Zo'n label wordt een
verzameling toegestane typen; de training beloont dan elke keuze binnen die groep.
"""

TYPES = [
    "tshirt", "overhemd", "blouse", "top", "trui", "vest", "hoodie", "blazer", "jas", "winterjas",
    "bodywarmer", "broek", "jeans", "legging", "korte_broek", "rok", "jurk", "sneakers", "nette_schoenen",
    "hakken", "sandalen", "pet", "tas", "riem", "horloge", "zonnebril", "sjaal", "sieraad", "geen_kleding",
    "laarzen",  # achteraan: toegevoegd in de tweede trainingsronde
]
COLORS = ["zwart", "blauw", "wit", "grijs", "roze", "beige", "groen", "rood", "bruin", "paars", "geel", "oranje", "turquoise"]
PATTERNS = ["solid", "striped", "checked", "floral", "graphic", "animal", "dotted", "other"]
MATERIALS = ["katoen", "synthetisch", "viscose", "wol", "acryl", "linnen", "leer", "denim"]

CATEGORY_OF = {
    **dict.fromkeys(["tshirt", "overhemd", "blouse", "top", "trui", "vest", "hoodie"], "top"),
    **dict.fromkeys(["blazer", "jas", "winterjas", "bodywarmer"], "outerwear"),
    **dict.fromkeys(["broek", "jeans", "legging", "korte_broek", "rok"], "bottom"),
    "jurk": "dress",
    **dict.fromkeys(["sneakers", "nette_schoenen", "hakken", "sandalen", "laarzen"], "shoes"),
    **dict.fromkeys(["pet", "tas", "riem", "horloge", "zonnebril", "sjaal", "sieraad"], "accessory"),
    "geen_kleding": "none",
}

# alexeygrigorev/clothing-dataset: telefoonfoto's van gewone mensen
CLOTHING = {
    "T-Shirt": ["tshirt"], "Polo": ["tshirt"], "Longsleeve": ["trui"], "Pants": ["broek", "jeans", "legging"],
    "Shoes": ["sneakers", "nette_schoenen", "hakken", "sandalen", "laarzen"], "Shirt": ["overhemd", "blouse"],
    "Dress": ["jurk"], "Outwear": ["jas", "winterjas", "bodywarmer"], "Shorts": ["korte_broek"], "Hat": ["pet"],
    "Skirt": ["rok"], "Undershirt": ["top"], "Blazer": ["blazer"], "Hoodie": ["hoodie"], "Top": ["top", "blouse"],
    "Blouse": ["blouse", "overhemd"],
}

# wargoninnovation/clothingdatasetsecondhand: Zweedse tweedehandskleding
SECONDHAND = {
    "t-shirt": ["tshirt"], "top": ["top", "tshirt", "trui", "blouse"], "tank top": ["top"], "trousers": ["broek"],
    "winter trousers": ["broek"], "rain trousers": ["broek"], "sweater": ["trui"], "dress": ["jurk"],
    "shirt": ["overhemd"], "jeans": ["jeans"], "blouse": ["blouse"], "cardigan": ["vest"], "shorts": ["korte_broek"],
    "skirt": ["rok"], "jacket": ["jas"], "jacker": ["jas"], "rain jacket": ["jas"], "denim jacket": ["jas"],
    "outerwear": ["jas", "winterjas"], "winter jacket": ["winterjas"], "hoodie": ["hoodie"], "tights": ["legging"],
    "blazer": ["blazer"], "tunic": ["blouse", "top", "jurk"], "vest": ["bodywarmer"],
    "training top": ["top", "tshirt", "trui"],
}
SECONDHAND_PATTERN = {
    "": "solid", "Plain": "solid", "none": "solid", "Striped": "striped", "Checkered print": "checked",
    "Floral print": "floral", "Logo print": "graphic", "Animal print": "animal", "Dots": "dotted", "Other": "other",
    "Geometric print": "other", "Lace": "other", "Embroidered": "other", "Glitter": "other", "Metallic": "other",
}
SECONDHAND_COLOR = {
    "Black": "zwart", "Blue": "blauw", "White": "wit", "Grey": "grijs", "Pink": "roze", "Beige": "beige",
    "Green": "groen", "Red": "rood", "Brown": "bruin", "Purple": "paars", "Yellow": "geel", "Orange": "oranje",
    "Turquoise": "turquoise",
}

# Fashion Product Images: productfoto's, vooral voor schoenen en accessoires
PRODUCT = {
    "Tshirts": ["tshirt"], "Shirts": ["overhemd"], "Tops": ["top", "blouse", "tshirt"], "Sweaters": ["trui"],
    "Sweatshirts": ["trui", "hoodie"], "Jackets": ["jas"], "Blazers": ["blazer"], "Jeans": ["jeans"],
    "Trousers": ["broek"], "Track Pants": ["legging"], "Leggings": ["legging"], "Tights": ["legging"],
    "Shorts": ["korte_broek"], "Skirts": ["rok"], "Dresses": ["jurk"], "Casual Shoes": ["sneakers"],
    "Sports Shoes": ["sneakers"], "Formal Shoes": ["nette_schoenen"], "Heels": ["hakken"],
    "Flats": ["nette_schoenen", "sandalen"], "Flip Flops": ["sandalen"], "Sandals": ["sandalen"],
    "Sports Sandals": ["sandalen"], "Caps": ["pet"], "Hat": ["pet"], "Handbags": ["tas"], "Backpacks": ["tas"],
    "Clutches": ["tas"], "Laptop Bag": ["tas"], "Duffel Bag": ["tas"], "Messenger Bag": ["tas"], "Belts": ["riem"],
    "Watches": ["horloge"], "Sunglasses": ["zonnebril"], "Scarves": ["sjaal"], "Stoles": ["sjaal"],
    "Mufflers": ["sjaal"], "Earrings": ["sieraad"], "Pendant": ["sieraad"], "Necklace and Chains": ["sieraad"],
    "Ring": ["sieraad"], "Bracelet": ["sieraad"], "Bangle": ["sieraad"],
    "Perfume and Body Mist": ["geen_kleding"], "Deodorant": ["geen_kleding"], "Nail Polish": ["geen_kleding"],
    "Lipstick": ["geen_kleding"], "Lip Gloss": ["geen_kleding"], "Foundation and Primer": ["geen_kleding"],
    "Water Bottle": ["geen_kleding"],
}
PRODUCT_COLOR = {
    "Black": "zwart", "White": "wit", "Blue": "blauw", "Navy Blue": "blauw", "Brown": "bruin", "Coffee Brown": "bruin",
    "Grey": "grijs", "Charcoal": "grijs", "Grey Melange": "grijs", "Red": "rood", "Maroon": "rood", "Green": "groen",
    "Olive": "groen", "Pink": "roze", "Purple": "paars", "Lavender": "paars", "Yellow": "geel", "Mustard": "geel",
    "Orange": "oranje", "Beige": "beige", "Khaki": "beige", "Tan": "bruin", "Turquoise Blue": "turquoise", "Teal": "turquoise",
}


# Polyvore: productfoto's; vooral voor laarzen en meer dameskleding
POLYVORE = [
    (r"boot(s|ies)$", ["laarzen"]), (r"pumps", ["hakken"]), (r"sneakers|athletic shoes", ["sneakers"]),
    (r"sandals|flip flops", ["sandalen", "hakken"]), (r"oxfords|loafers|dress shoes", ["nette_schoenen"]),
    (r"^coats$|men's coats", ["jas", "winterjas"]), (r"jackets$", ["jas"]), (r"blazers", ["blazer"]),
    (r"sweaters$", ["trui"]), (r"cardigans", ["vest"]), (r"hoodies", ["hoodie"]), (r"sweatshirts", ["trui", "hoodie"]),
    (r"t-shirts$|polos", ["tshirt"]), (r"tank tops|camisoles", ["top"]), (r"blouses", ["blouse"]),
    (r"casual shirts|men's shirts|dress shirts", ["overhemd"]), (r"jeans$", ["jeans"]), (r"skirts$", ["rok"]),
    (r"shorts$", ["korte_broek"]), (r"leggings", ["legging"]), (r"^pants$|casual pants|dress pants", ["broek"]),
    (r"dresses$|gowns", ["jurk"]), (r"earrings|necklaces|bracelets|^rings", ["sieraad"]), (r"sunglasses", ["zonnebril"]),
    (r"watches$", ["horloge"]), (r"bags$|backpacks|clutches", ["tas"]), (r"belts$", ["riem"]), (r"scarves$", ["sjaal"]),
    (r"hats$", ["pet"]),
]


def material_of(text: str) -> str | None:
    """'95% bomull 5% elastan' -> 'katoen' (het hoofdmateriaal); None als het onduidelijk is."""
    import re

    words = [
        ("katoen", r"cott?|bomull|katoen"), ("viscose", r"visc|visk|modal|lyocell|rayon"),
        ("synthetisch", r"poly|nylon"), ("wol", r"wool|ull\b|cashmere|kashmir|mohair"),
        ("acryl", r"acryl|akryl"), ("linnen", r"linen|\blin\b|linne"), ("leer", r"leather|l[aä]der|skinn|suede"),
    ]
    best = None
    for pct, chunk in re.findall(r"(\d+)\s*%\s*([^\d%]+)", (text or "").lower()):
        for name, pattern in words:
            if re.search(pattern, chunk):
                if best is None or int(pct) > best[0]:
                    best = (int(pct), name)
                break
    return best[1] if best and best[0] >= 50 else None
