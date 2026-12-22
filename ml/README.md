# Eigen kledingherkenner

Een convolutioneel neuraal netwerk (MobileNetV3-Large) dat op één foto het type,
de kleuren, het patroon en vaak het materiaal van een kledingstuk herkent. Het
draait in de serverfunctie `classify-item`: zonder sleutel, zonder quotum, en je
foto gaat naar geen enkele externe dienst.

## Wat het wel en niet ziet

| Kenmerk | Hoe |
|---|---|
| Type (28 soorten) en categorie | netwerk |
| Kleuren (13) | netwerk |
| Patroon (8) | netwerk |
| Materiaal | netwerk, alleen ingevuld als het zeker genoeg is; anders vul je het zelf in |
| Seizoen, formaliteit, warmte | afgeleid van type en materiaal (`_shared/cnn/recognize.ts`); een startpunt, geen waarneming |
| Merk, stijl | niet; vul je zelf in |

Laarzen zitten niet als eigen soort in de trainingsdata en komen dus uit op een
ander schoentype.

## Resultaten

De training loopt nog; de eindcijfers volgen. De gewichten in de repository zijn tot die tijd een tussenmodel.

## Trainingsdata

| Bron | Waarvoor | Licentie |
|---|---|---|
| [Clothing dataset](https://github.com/alexeygrigorev/clothing-dataset) (Alexey Grigorev e.a.) | telefoonfoto's van gewone mensen; ook de eerlijke test | vrij te gebruiken, ook commercieel |
| [Clothing dataset for second-hand fashion](https://huggingface.co/datasets/wargoninnovation/clothingdatasetsecondhand) (Wargön Innovation, [origineel](https://zenodo.org/records/13788681)) | type, patroon, kleur en materiaal | CC BY 4.0 (naamsvermelding) |
| [Fashion Product Images](https://huggingface.co/datasets/benitomartin/fashion-product-images-small-384x512) | schoenen en accessoires | herkomst webwinkelfoto's, geen licentie vermeld op deze kopie |
| [Imagenette](https://github.com/fastai/imagenette) | voorbeelden van "geen kleding" en achtergronden | deelverzameling van ImageNet, voor onderzoek |

Voor eigen gebruik is dit prima. Wil je de app commercieel aanbieden, train dan
opnieuw zonder de onderste twee.

## Zelf trainen

```bash
python -m venv venv && venv/bin/pip install torch torchvision numpy pillow scipy pyarrow
```

Zet de parquet-bestanden in `data/sh/` en `data/fpi2/`, pak `imagenette2-160` uit in
`data/`, clone de clothing-dataset, en draai:

```bash
venv/bin/python prepare.py data ../clothing-dataset
```

```bash
venv/bin/python train.py data run
```

```bash
venv/bin/python evaluate.py run data && venv/bin/python export.py run
```

`train.py` duurt ongeveer een uur op vier processorkernen. `export.py` schrijft
`supabase/functions/_shared/cnn/weights.ts`; daarna de functie opnieuw uploaden.

## Hoe het werkt

- **Transfer learning:** het netwerk begint met algemene beeldkennis (ImageNet) en leert daarna kleding.
- **Geplakte achtergronden:** losse kledingstukken komen tijdens het trainen op steeds andere achtergronden, zodat het netwerk naar het kledingstuk kijkt en niet naar de studio.
- **Grove labels:** "Shoes" of "Pants" telt als een groep; elke keuze binnen de groep is goed.
- **Eerlijke test:** de telefoonfoto's zijn gesplitst per inzender, dus het netwerk heeft nooit iets van de testpersonen gezien.
- **Klein genoeg voor de server:** gewichten zijn afgerond naar 8 bits (4,8 MB) en `cnn/net.ts` rekent alles uit zonder externe bibliotheek, in ongeveer 0,4 seconde.
