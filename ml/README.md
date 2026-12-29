# Eigen modellen

Drie kleine netwerken: **herkennen** wat het is, **uitknippen** voor aan de rail en **passen** (hoe goed
stukken bij elkaar horen). Een vierde, de **kleermaker**, wijst hals, boorden en zoom aan. Dat gebruikt de app om kleding
recht te hangen, en het is de basis van de 3D-weergave.

# 1. Herkennen

Een convolutioneel neuraal netwerk (MobileNetV3-Large) dat op één foto het type,
de kleuren, het patroon en vaak het materiaal van een kledingstuk herkent. Het
draait in de serverfunctie `classify-item`: zonder sleutel, zonder quotum, en je
foto gaat naar geen enkele externe dienst.

## Wat het wel en niet ziet

| Kenmerk | Hoe |
|---|---|
| Type (29 soorten) en categorie | netwerk |
| Kleuren (13) | netwerk |
| Patroon (8) | netwerk |
| Materiaal | netwerk, alleen ingevuld als het zeker genoeg is; anders vul je het zelf in |
| Seizoen, formaliteit, warmte | afgeleid van type en materiaal (`_shared/cnn/recognize.ts`); een startpunt, geen waarneming |
| Merk, stijl | niet; vul je zelf in |

Laarzen komen uit de Polyvore-outfits (zie onder); de andere bronnen kennen ze niet als
eigen soort.

## Resultaten

Gemeten op foto's die het netwerk nooit zag, met de 8-bits gewichten die de app gebruikt:

| Testfoto's | Categorie goed | Type goed |
|---|---|---|
| Telefoonfoto's van onbekende mensen (823), het eerlijkst | 93,0% | 84,8% |
| Tweedehands, plat gefotografeerd | 92,0% | 76,0% |
| Productfoto's van schoenen en accessoires | 98,3% | 92,1% |
| Geen kleding herkend als geen kleding | 98,8% | |

Hoofdkleur 81,5%, patroon 72,4%, materiaal 63,3% (daarom vult de app materiaal alleen in
als het netwerk zeker genoeg is). Laarzen: 87% goed (106 stuks). Zegt het netwerk zwart, grijs of wit terwijl de stof
duidelijk gekleurd is, dan wint de gemeten kleur; dat scheelt vooral bij donkerrood.

### Winkelfoto's

De meeste kleding komt inmiddels van een winkelfoto: strak, op wit. De eerste rondes zagen zulke foto's haast alleen met een
andere achtergrond erachter. `shop_data.py` maakt van 63.000 winkelfoto's oefenstof, met de soort, kleur, patroon en stof die de
winkel er zelf bij schrijft, en `shop_train.py` leert daarvan. Een vijfde van het oude netwerk gaat er aan het eind weer doorheen.
Gemeten op foto's die niet in de training zaten (`evaluate_shop.py`):

| Winkelfoto's | Eerst | Nu |
|---|---|---|
| Herenkleding, soort goed (796) | 92,5% | 96,2% |
| Alle producten, soort goed (2828) | 89,5% | 93,4% |
| Losse stukken uit Polyvore, soort goed (3172) | 65,1% | 83,1% |
| Hoofdkleur (4670) | 66,3% | 72,2% |
| Patroon, elke soort even zwaar (1136) | 56,8% | 71,2% |
| Stof, elke soort even zwaar (1073) | 35,3% | 60,9% |

In de hele keten van de app, met zeventig herenstukken uit winkels: soort goed van 86% naar 97%, en de app vraagt nog bij 3% of het
klopt in plaats van bij 11%.

Zwakke plekken: vesten en hoodies (vaak trui genoemd), blouses en viscose. Marineblauw wordt soms zwart of grijs.

## Trainingsdata

| Bron | Waarvoor | Licentie |
|---|---|---|
| [Clothing dataset](https://github.com/alexeygrigorev/clothing-dataset) (Alexey Grigorev e.a.) | telefoonfoto's van gewone mensen; ook de eerlijke test | vrij te gebruiken, ook commercieel |
| [Clothing dataset for second-hand fashion](https://huggingface.co/datasets/wargoninnovation/clothingdatasetsecondhand) (Wargön Innovation, [origineel](https://zenodo.org/records/13788681)) | type, patroon, kleur en materiaal | CC BY 4.0 (naamsvermelding) |
| [Fashion Product Images](https://huggingface.co/datasets/benitomartin/fashion-product-images-small-384x512) | schoenen, accessoires en winkelfoto's van kleding | herkomst webwinkelfoto's, geen licentie vermeld op deze kopie |
| [Maryland Polyvore](https://github.com/xthan/polyvore-dataset) (Han e.a., 2017) | complete outfits: het pasmodel en laarzen | Apache 2.0 op de dataset; de productfoto's zelf komen van webwinkels |
| [Fashionpedia](https://fashionpedia.github.io/home/) (Jia e.a., 2020) | welk soort kleding ergens zit, op foto's van mensen | annotaties CC BY 4.0; de foto's komen van Flickr en andere sites, met per foto een eigen licentie, ook niet-commerciële |
| [Imagenette](https://github.com/fastai/imagenette) | voorbeelden van "geen kleding" en achtergronden | deelverzameling van ImageNet, voor onderzoek |

Voor eigen gebruik is dit prima. Wil je de app commercieel aanbieden, train dan
opnieuw zonder de productfoto's, Polyvore, Imagenette en Fashionpedia-foto's met een niet-commerciële licentie.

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
`supabase/functions/_shared/cnn/weights.ts`. Zet het daarna online (hieronder).

## Online zetten

De getallen van de netwerken zijn samen 14 MB en Supabase neemt zonder Docker maar 5 MB per upload aan. Daarom gaan ze
niet mee: `namer.ts`, `scissors.ts`, `kinds.ts` en `points.ts` halen hun getallen van GitHub, op een vaste commit. Na het trainen:

1. Commit en push het nieuwe `weights.ts`, `scissors_weights.ts`, `kinds_weights.ts` of `points_weights.ts`.
2. Zet de code van die commit in de importregel bovenin het bijbehorende bestand.
3. Upload de functies opnieuw (zie de hoofd-README).

## Hoe het werkt

- **Transfer learning:** het netwerk begint met algemene beeldkennis (ImageNet) en leert daarna kleding.
- **Geplakte achtergronden:** losse kledingstukken komen tijdens het trainen op steeds andere achtergronden, zodat het netwerk naar het kledingstuk kijkt en niet naar de studio.
- **Grove labels:** "Shoes" of "Pants" telt als een groep; elke keuze binnen de groep is goed.
- **Eerlijke test:** de telefoonfoto's zijn gesplitst per inzender, dus het netwerk heeft nooit iets van de testpersonen gezien.
- **Klein genoeg voor de server:** gewichten zijn afgerond naar 8 bits en `cnn/net.ts` rekent alles uit zonder externe bibliotheek. Het zware rekenwerk zit in een kleine WebAssembly-kern (`ml/wasm`), die twee tot vijf keer zo snel is als gewone code.

## Een bibliotheek om mee te vergelijken: geprobeerd, niet gebruikt

Het idee: vergelijk een nieuwe foto met duizenden kledingstukken waarvan we alles al weten, en laat de stukken die er het
meest op lijken meestemmen. Getest met 18.500 stukken uit het tweedehands-archief, op foto's die niemand kende.

| | Netwerk op zijn best | Met bibliotheek op zijn best |
|---|---|---|
| Patroon goed | 71,1% | 70,4% (verschil valt binnen de ruis) |
| Patroon, elke soort even zwaar | 60,9% | 62,1% |
| Materiaal goed / elke soort even zwaar | 64,7% / 53,4% | 64,3% / 54,7% |

Eerst leek het 3 punten te winnen. Dat kwam doordat de bibliotheek vaker "effen" en "katoen" zei, de meest voorkomende
antwoorden; prints herkende hij juist minder vaak (45% werd 28%). Bij de soort kledingstuk hielp het ook niet. Daarom zit
dit niet in de app. Voor de **vorm** werkt een bibliotheek wel, zie Recht hangen.

# 2. Uitknippen

Een apart netwerk (`distill.py`) zegt per beeldpunt of het bij het kledingstuk hoort. Het kijkt op
320 punten breed, scherper dan de herkenner (192).

Het leert van een veel groter model, BiRefNet lite (MIT-licentie). Dat knipt bijna foutloos, maar
heeft per foto zo'n 9 seconden en gigabytes geheugen nodig: te zwaar voor de gratis server.
Daarom omlijnt het grote model eenmalig een stapel telefoonfoto's (`teacher_masks.py`), en
leert ons kleine model die omlijning na te doen. Je foto's gaan dus nog steeds nergens anders heen.

De uitsnede wordt bewaard als WebP (`_shared/cnn/webp.ts`, libwebp als WebAssembly via `@jsquash/webp`; de kern staat als tekst in
`webp_write.ts` en `webp_read.ts`, gemaakt door `wasm/webp.mjs`). Zeven proeffoto's gingen van 3260 KB als PNG naar 500 KB, zonder
zichtbaar verschil (midden 41 dB) en zonder extra rekentijd: 35 ms per stuk.

Overlap met de omlijning van het grote model, op 50 telefoonfoto's van mensen die niet in de training zitten:

| | Oud | Nieuw |
| --- | --- | --- |
| Gemiddelde overlap | 82,7% | 95,3% |
| Slechtste tiende | 52,8% | 80,1% |
| Foto's onder 90% | 27 van 50 | 8 van 50 |

Geoefend op ruim 600 omlijnde foto's. Lastig blijft: kleding in bijna dezelfde kleur als de ondergrond, en
een drukke stof tussen de broekspijpen.

## Kleding die iemand aanheeft

Webwinkels tonen kleding vaak gedragen. Het netwerk kende alleen losse stukken en knipte het model dus mee uit.
Daarom leert het ook van `worn_masks.py`: daarin wijst SegFormer B2 (MIT-licentie) op webwinkelfoto's aan wat stof is en
wat huid, haar of een ander kledingstuk. `distill.py` mengt beide stapels half om half en toetst ze apart:

| Overlap op foto's die niet in de training zitten | Voor | Na |
| --- | --- | --- |
| Losse stukken op telefoonfoto's (50) | 95,3% | 95,2% |
| Gedragen door een model (102) | 63,6% | 96,1% |

De oefenfoto's van modellen (449) komen uit dezelfde set productfoto's als bij Herkennen; daarvan is geen licentie
bekend, dus voor een commerciële app moet je dit deel overdoen met eigen foto's. Wat blijft: bedekt een arm of haar de
stof, dan mist dat stukje ook in de uitsnede.

```bash
venv/bin/python worn_masks.py data/fpi2 gedragen && venv/bin/python distill.py maskers,gedragen data run2 28 3 verder
```

### Welk stuk op de foto

Een foto van de schoen aan je voet laat ook je broek en je sok zien. Het uitknipnetwerk ziet dat als een stuk: zo'n
sneaker werd een bovenstuk, op zijn kop aan een hanger. Een tweede netwerk (`kinds.ts`) zegt daarom
per punt welk soort kleding daar zit, en `parts.ts` maakt er losse stukken van en kiest er een: het stuk dat er het meest
helemaal op staat. Zit er in de omtrek van het uitknipnetwerk niets anders dan dat ene stuk, dan verandert er niets.
Anders kijken beide netwerken nog een keer van dichtbij, en herkent het herkennen alleen nog dat stuk. De andere stukken
worden een keuze in de app ("Welk stuk bedoel je?").

- **Netwerk**: MobileNetV3-Large zoals die op ImageNet geleerd heeft, met een klein opbouwdeel (320 naar 80 punten). Alleen de
  laatste lagen leren mee. Het uitknipnetwerk zelf hiervoor bijscholen leerde trager en maakte losse stukken slechter.
- **Voorbeelden**: Fashionpedia (9000 foto's, plus 6500 uitsneden van dichtbij met schoenen, sokken, tassen en hoeden), de losse
  en gedragen stukken van hierboven, en losse stukken geplakt op echte vloeren en bedden.

Gemeten op foto's die niet in de training zitten:

| | Alleen uitknippen | Met `kinds.ts` |
| --- | --- | --- |
| Foto's van mensen (140): overlap met een echt kledingstuk | 43,8% | 49,8% |
| waarvan het stuk goed los komt (overlap boven 70%) | 21% | 34% |
| Losse en gedragen stukken van hierboven (152): overlap | 95,1% | 94,9% |

Van die 152 kregen er drie een andere uitsnede: een werd beter, twee (een jurk met een andere onderkant en een drukke rok) werden
in tweeën geknipt. Daarom staat er bij een bovenstuk met een onderstuk altijd "Jurk" als keuze bij: dan horen ze bij elkaar.
Wat moeilijk blijft: kleine figuren op straat, donkere foto's, en dunne bandjes. Een dikke sneaker lijkt van veraf soms een
tas; zitten die twee aan elkaar vast, dan beslist de blik van dichtbij (`settle`).

Nog 45 minuten verder leren, met veel meer foto's van voeten, schoenen en sokken, hielp niet genoeg. Op losse punten werd het
netwerk beter (samen van 39,6% naar 42,8%), maar de uitsnedes zelf niet: losse stukken gingen van 94,9% naar 94,0%
overlap, foto's van mensen van 49,8% naar 50,2%, en een sok bleef in de schoen zitten. Die versie staat dus niet in de app.
Wat het netwerk laat zitten, veeg je in de app zelf weg (`wipe.ts`). Zo'n uitsnede wordt daarna niet meer vanzelf opnieuw geknipt.

```bash
venv/bin/python part_views.py fashionpedia soorten 9000 && venv/bin/python part_views.py fashionpedia soorten 6500 klein
venv/bin/python train_kinds.py maskers,gedragen soorten data run3 22 && venv/bin/python train_kinds.py maskers,gedragen soorten data run3 20 4 verder
```

Stopt het trainen halverwege, geef dan hetzelfde commando nog een keer: het gaat verder waar het was.

### Nawerken

In de app:

- **Nawerken** (`refine.ts`): de rand volgt de kleuren van de foto zelf, op dubbele scherpte.
- **Schone rand** (`cleanRim` in `cutout.ts`): in randpixels zit nog wat achtergrond gemengd; die krijgen de kleur van de stof ernaast.

`train_cutout.py` en `real_masks.py` maken de eerste, grovere versie waar `distill.py` mee begint.

## Strijken

`iron.ts` haalt kreukels uit de uitsnede. Dat is rekenwerk, geen getraind model:

- Een kreukel maakt stof geleidelijk lichter of donkerder, zonder de kleur te veranderen. Een opdruk, streep of naad is een harde stap of een andere kleur.
- Alleen de zachte verschillen worden opgeteld tot een schaduwkaart, en die delen we eruit.
- Ribstof en breisels wisselen ook zacht, maar regelmatig. Herhaalt de structuur zich overal, dan blijft die staan.
- Een tiende van de vorm blijft staan, anders lijkt het van karton. Schoenen en accessoires worden niet gestreken.
- Een ruit of brede streep krijgt de voorzichtige stand (`print` in `pressFor`): gewoon strijken maakte er een effen vlak van. Naast elkaar gelegd
  op 44 geruite en gestreepte stukken zag voorzichtig er nooit slechter uit, ook niet qua kreukels.
- Wit wordt alleen opgelicht als het netwerk zeker genoeg is van wit, en niet bij een fijne ruit of als een andere kleur bijna even waarschijnlijk is.
  Een mintgroene trui of een pepita-broek werd anders bijna wit. Gekleurde stukken die ten onrechte oplichtten: van 2,5% naar 1,3%.

Hoe hard elk van die stappen werkt, hangt af van de stof (zie hieronder). Bij effen stof gaat het nog een stap verder: alles
wat dezelfde kleur heeft en alleen lichter of donkerder is, wordt gelijkgetrokken (`level` in `iron.ts`).

Een getraind strijkmodel is ook geprobeerd; dat voegde niets toe. Wat niet lukt: scherpe, diepe vouwen met een
harde schaduwrand blijven deels zichtbaar. De gewone foto blijft altijd bewaard en is in de app met een tik te zien.

## Stof

Elk kledingstuk heeft een veld `fabric` met een van dertien stoffen: tricot, brei, katoen, linnen, satijn, denim, keper,
corduroy, wol, leer, suede, nylon of dons. `fabricOf` in `supabase/functions/_shared/fabric.ts` kiest hem uit het materiaal, de
soort en de naam van het stuk; weten die het niet, dan telt wat het netwerk op de foto zag. Kies je hem zelf in de app, dan
blijft dat staan (`fabric_by_hand`). Alles luistert ernaar:

| Waar | Wat | Bestand |
| --- | --- | --- |
| Strijken | hoeveel van vouwen, vlekken en lijntjes eruit gaat, en hoe bol de rand oogt | `care` in `_shared/fabric.ts` |
| Aan het rek | hoe ver het zwaait, hoe traag het terugkomt en hoe snel het stilhangt | `swayOf` in `mobile/src/lib/fabric.ts` |
| In 3D | weefsel en glans, stijfheid, dikte en demping | `KIND`, `VALT`, `LOS` en `DEMPT` in `tailor/src` |

`fabricOf` staat ook in de app; verander je er een, verander dan ook de ander.

## Winkelfoto's

Een productfoto is scherper en rechter dan een foto van je bed, dus daar gaat het anders:

- `packshot.ts` kiest uit alle foto's van een product die waarop het stuk los staat, zonder iemand erin en in de goede kleur.
- Draagt iemand het op alle foto's, dan zoekt `looseShot` in `catalog.ts` precies dat stuk bij andere winkels, op naam, op artikelnummer
  en op de foto zelf. Het telt pas als de streepjescode of stijlcode klopt, of als de naam woord voor woord gelijk is en de kleur ook
  (`codes.ts`). In een proef met 35 gedragen stukken lukte dat 7 keer, vooral bij bekende merken; alle 7 waren het goede stuk.
- `closer` in `catalog.ts` vraagt de winkel alleen het deel van de foto waar het stuk op staat, zodat alle pixels naar de stof gaan.
- `plain.ts` gebruikt de egale achtergrond: resten daarvan gaan weg, en witte strepen of zolen van schoenen komen terug.
- Er wordt zachter gestreken (`care(stof, true)`), want de winkel heeft het al gedaan.
- **Kleur:** een winkel schrijft zelf op welke foto bij welke kleur hoort. Foto's van een andere kleur doen niet mee (`readFile`). Van 76 stukken
  die in meer kleuren te koop zijn, zat er eerst bij 42 een verkeerde kleur tussen de gekozen foto's, nu bij geen.
- **Patroon:** het netwerk leerde van gewone foto's en ziet op een gladde productfoto te vaak iets wat er niet is. De naam van de winkel
  gaat daarom voor ("gestreept", "ruit"); zonder zo'n woord telt het netwerk alleen als het minstens 75% zeker is (`shopPattern`), en anders
  is het effen. Op 129 winkelfoto's kregen eerst 20 van de 48 effen stukken een patroon, nu 2. Van de stukken mét patroon klopt nu 72 van de 81, dat was 60.
  Dat was met het vorige netwerk en een grens van 60%. Het netwerk van de winkelfoto's ziet zonder hulp van de naam 64% van de patronen (dat was 41%)
  en verzint er minder bij effen stukken (3,9%, dat was 6,6%).

## Welke kant is boven

Wie een trui op bed fotografeert, houdt zijn telefoon vaak dwars. Zo'n trui hing eerst op zijn kant aan het rek, en het
herkenningsnetwerk zag hem aan voor een jurk of een broek. `upright.py` leert daarom een heel klein netwerk (24.000 gewichten)
welke kant boven is. Het kijkt alleen naar het uitgeknipte stuk, in vier standen, en neemt het gemiddelde. De foto wordt
gedraaid voordat hij wordt herkend en geknipt, maar alleen als het netwerk meer dan 80% zeker is en het stuk er rechtop ook
echt uitziet als kleding. Schoenen, tassen en mutsen blijven liggen zoals ze liggen.

| Stukken die niet in de training zaten, bij die grens | Ten onrechte gedraaid | Goed rechtgezet |
|---|---|---|
| Telefoonfoto's | 0,3% | 91,1% |
| Tweedehands, plat gefotografeerd | 0,7% | 87,4% |
| Productfoto's | 2,2% | 76,7% |

Met de hele keten (knippen, draaien, herkennen) op 42 telefoonfoto's in vier standen hing 95% daarna rechtop. Wat overblijft
draai je zelf met de knop bij het stuk; die stand blijft staan, ook als het netwerk later verandert.

```bash
venv/bin/python upright.py data run2
```

De getallen (32 KB) staan in `upright_weights.ts` en gaan gewoon mee met de functies.

## Recht hangen

`straighten.ts` maakt van een scheef neergelegd stuk een stuk dat netjes hangt, met je eigen stof:

1. Het puntennetwerk van de kleermaker (zie 4) wijst hals, schouders, boorden, zoom, taille en pijpen aan. Zo krijgt elk punt
   van de rand een vaste betekenis.
2. Links en rechts worden gemiddeld. Zit een mouw aan een kant tegen het lijf geplakt, dan komt de kier van de andere kant.
3. De **vormenbibliotheek** (`shapes.py`, `shapes.ts`) trekt de rand een klein beetje (30%) naar de vijf nette stukken die er
   het meest op lijken. Die bibliotheek is gemaakt van 4.623 bestaande kledingstukken, samengevoegd tot 214 voorbeeldvormen.
4. De stof wordt zacht in de nieuwe rand getrokken. Punten mogen langs de rand schuiven, zodat een print rustig blijft.

Het stuk blijft zoals het was als het netwerk twijfelt, als de stof te veel zou rekken, als de vorm nergens op lijkt of als er
een groot gat in de uitsnede zit. Schoenen en accessoires doen niet mee.

Gemeten door 200 nette productfoto's scheef, golvend en rafelig te maken en ze daarna recht te hangen, met een bibliotheek
waar deze stukken niet in zaten:

| | Scheef | Recht gehangen |
|---|---|---|
| Overlap met het origineel | 86,1% | 93,4% |
| Links en rechts ongelijk (deel van de maat) | 5,0% | 2,2% |
| Afwijking van het 3D-patroon van de kleermaker | 5,5% | 4,7% |

Bij 80% van de stukken durft hij het aan; bij 3% daarvan werd de overlap iets slechter, hoogstens 1,7 punt. De bibliotheek zelf
maakt de rand maar 4 tot 5% nauwkeuriger; hij is vooral nuttig om vreemde vormen te herkennen en met rust te laten. Echt
asymmetrische kleding (een schuine zoom, een schouder bloot) wordt te symmetrisch als de grenzen dat niet tegenhouden.

De productfoto's komen uit Polyvore (zie Trainingsdata). In de app zitten alleen omtrekken die elk het gemiddelde zijn van
minstens drie stukken: geen foto's en geen herkenbaar product.

```bash
venv/bin/python shapes.py data punten.pt
```

# 3. Passen

`train_outfits.py` leert van zo'n 14.500 door mensen samengestelde outfits (Polyvore) welke stukken
bij elkaar horen. De score is een optelsom over paren van kleur, patroon en stijl; daardoor
kan de app precies zeggen wélk paar en wélk aspect wringt, zonder taalmodel.

| Test | Resultaat | Gokken |
|---|---|---|
| Echte outfit tegenover dezelfde outfit met een verwisseld stuk van dezelfde soort | 83,3% | 50% |
| Het ontbrekende stuk kiezen uit vier | 56,4% | 25% |
| Herenoutfits (maar 65 teststuks) | 73,2% | 50% |

Deze cijfers zijn niet te vergelijken met die uit wetenschappelijke artikelen: een deel van de
oude Polyvore-foto's ontbreekt.

Goed om te weten:

- **98% van de outfits is dameskleding.** Voor herenkleding is het oordeel minder zeker.
- **De smaak is die van Polyvore rond 2015.** Het is een mening, geen wet.
- **Twee bovenstukken over elkaar** komen te weinig voor; dat paar telt niet mee.
- **De score is een percentage:** 80 betekent beter dan 80% van willekeurige combinaties van telefoonfoto's.

## Luisteren: een zin wordt een opdracht

`mobile/src/lib/ask.ts` leest een zin en maakt er een opdracht van: outfit, zoeken, aandoen, bewaren, was, schoon of tonen, met de dag, de
gelegenheid, het weer en welke stukken er wel en niet bij moeten. Het zijn regels en woordenlijsten, geen model, dus het antwoord is er
meteen en er gaat niets van je telefoon af.

Googles open model Gemma 4 E2B (2,5 GB) is ernaast gelegd. Het draaide op een gewone processor, zonder bijtraining en met een korte uitleg erbij:

| Test | `ask.ts` | Gemma 4 E2B |
|---|---|---|
| 40 zelfgeschreven zinnen (de regels zijn hierop gemaakt) | 40 | 17 |
| Nieuwe zinnen, voordat de regels erop waren aangepast | 182 van 213 (85%) | 53 van 107 (50%), op de helft van dezelfde zinnen |
| Tijd per zin | onder 1 ms | bijna 3 s |

De nieuwe zinnen schreef Gemma zelf; onzin is er met de hand uitgehaald. De 31 missers zijn daarna gebruikt om de regels te verbeteren
(nu 208 van 213), dus dat laatste getal zegt niets meer over nieuwe zinnen. Gemma past ook niet in een webapp op een iPhone, vanwege de
download en het geheugen. In een echte app kan het later alsnog: het hoeft dan alleen dezelfde `Order` terug te geven.

Nagekeken op 26 december 2026: Gemma 4 is nog steeds de nieuwste algemene versie. De twee grootste (31B en 26B A4B) draaien gratis
bij Google via de Gemini API, maar dan gaan je vragen naar Google, en in Europa mag een app voor gebruikers daar alleen de
betaalde variant voor gebruiken. EmbeddingGemma 2 (740M, tekst en beeld) is te groot voor een serverfunctie van 256 MB. De app
gebruikt daarom geen Gemma.


# 4. De kleermaker (3D)

Voor 3D moet de app weten waar de hals, oksels, boorden en zoom zitten. Een netwerk van 991.477 getallen
wijst op één uitgeknipte foto tot 21 punten aan, en ziet tegelijk welke donkere plekken schaduw zijn. Hoe die
punten een kledingstuk worden, staat in `tailor/README.md`.

## Hoe het geleerd heeft

- **Verzonnen kleding** (`garments.py`): 40.000 getekende shirts, truien, jassen, broeken en rokken, met echte stof uit
  vrije foto's, plooien, scheve hoeken en slordige uitsnedes. Omdat ze getekend zijn, is elk punt precies bekend.
- **Zelfstudie op echte foto's** (`teach.py`): het netwerk bekijkt elke oefenfoto acht keer, gespiegeld, gedraaid en
  lichter. Alleen punten waar het acht keer hetzelfde ziet, tellen als les. Zo waren 515 van de 553 echte foto's bruikbaar,
  zonder dat iemand ze met de hand hoefde te markeren.
- **Twee taken tegelijk**: punten en schaduw. De schaduwkaart haalt oude kreukels uit de stof.

## Resultaat

Gemeten op 21 echte telefoonfoto's die het netwerk nooit zag en die met de hand zijn gemarkeerd (`hand.py`).
De afwijking is een deel van de grootte van het kledingstuk:

| | Middelste afwijking | Gemiddeld | Binnen 5% |
|---|---|---|---|
| Alleen verzonnen kleding | 1,1% | 2,1% | 91% |
| Met zelfstudie op echte foto's | 1,1% | 1,8% | 94% |

Eenentwintig foto's is een kleine test, dus zie dit als richting en niet als garantie. Het gaat vooral mis bij mouwen die
tegen het lijf aan liggen. Lukt een stuk niet, dan laat de app het als bolle vorm zien in plaats van genaaid.

## Zelf trainen

Zet in de map `CLOSETH_DATA` de mappen `train` en `test` (per foto een `.jpg` en een masker `.png` van 512 bij 512) en
`images.csv` van de [clothing dataset](https://github.com/alexeygrigorev/clothing-dataset) (CC0). In `ml/tailor`:

```bash
python patches.py && python make.py 40000
```

```bash
python train.py b.pt 800 0.003 && python teach.py b.pt real1
```

```bash
python train.py c.pt 2000 0.0028 b.pt real1 && python export.py c.pt ../../tailor/src/net.json ../../supabase/functions/_shared/cnn/points_weights.ts
```

# Alles opnieuw trainen

Doorloop eerst de stappen bij "Zelf trainen" hierboven; die geven de map `run`. Wat `prepare_outfits.py`
nodig heeft, staat bovenin dat bestand. `real_masks.py` gebruikt ook `opencv-python-headless`.

```bash
venv/bin/python prepare_outfits.py data
```

```bash
venv/bin/python train_joint.py data run run2 && venv/bin/python train_outfits.py data run2
```

Daarna de ronde met winkelfoto's (ongeveer drie kwartier). Het pasmodel gebruikt de vingerafdruk van de herkenner en moet dus mee:

```bash
venv/bin/python shop_data.py data && venv/bin/python shop_train.py data run2 run3 && venv/bin/python evaluate_shop.py data run2 run3
```

```bash
venv/bin/python features.py run3 data && venv/bin/python train_outfits.py data run3
```

```bash
venv/bin/python train_cutout.py data run2 && venv/bin/python real_masks.py data run2 && venv/bin/python train_cutout.py data run2
```

```bash
venv/bin/python teacher_masks.py birefnet_lite.onnx ../clothing-dataset maskers && venv/bin/python distill.py maskers data run2
```

```bash
venv/bin/python export.py run3 && venv/bin/python export_outfits.py run3 data 4
```

Hoog het laatste getal (de versie) elke keer op: de app bekijkt je kleding dan vanzelf opnieuw.
Verandert alleen het uitknippen of strijken, hoog dan `CUT_VERSION` in `_shared/fit/score.ts` op.

## Meerdere foto's per kledingstuk

Je kunt tot vijf foto's van een stuk maken. Per verzoek bekijkt de functie er een (rekentijd), daarna:

- **Herkennen:** de kansen van alle foto's worden gemiddeld (`_shared/cnn/merge.ts`).
- **Definitieve foto:** elke uitsnede krijgt een cijfer voor twijfel, gladde rand, vrij liggen en scherpte (`judge` in `cutout.ts`). De hoogste wint; in de app kun je zelf een andere kiezen.
- **Nawerken:** het masker wordt bijgewerkt met de kleuren van de foto zelf (`refine.ts`), op dubbele scherpte.

| Meting | Een foto | Meer |
| --- | --- | --- |
| Soort, 1707 tweedehands stukken (voorkant / voor- en achterkant) | 76,9% | 77,8% |
| Stof, zelfde stukken | 63,8% | 65,1% |
| Overlap uitsnede zonder / met nawerken (360 samengestelde beelden) | 97,8% | 98,8% |

De winst bij het herkennen is klein. Kiezen op cijfer leverde op de samengestelde beelden niets extra op: die
zijn daarvoor te makkelijk. Op 80 echte telefoonfoto's (met het oog beoordeeld) kregen de duidelijk mislukte
uitsnedes wel steeds een laag cijfer; ook een paar goede kregen dat. Er zijn geen testfoto's van hetzelfde stuk op
verschillende ondergronden, dus de winst van kiezen is niet in een getal bekend.

Foto's worden niet pixel voor pixel samengevoegd: stof valt per foto anders, en dan wordt het beeld juist waziger.
