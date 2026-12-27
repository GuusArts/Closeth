# Closeth

Slimme kledingkast voor iOS en Android, met een paar dingen die hij goed doet:

- **Start zegt wat je kunt doen.** Vijf grote knoppen op een scherm: je outfit van vandaag (met de score), iets toevoegen, een
  label scannen, passen op je foto en je outfit voor morgen. De app begint altijd hier, ook als je hem op een ander tabblad achterliet.
- **Scan een label.** Sta je in de winkel, richt dan de camera op het kaartje. Closeth leest merk, naam, code, prijs en stof,
  zoekt het stuk erbij en hangt het op proef of in je kast. Kent geen winkel de code, dan maak je een foto van het stuk
  en gaan de gegevens van het label mee. Het lezen gebeurt op je telefoon; daarvoor gaat er geen beeld van de camera weg.
- **Outfits kiezen aan het rek.** Elke kledinggroep heeft zijn eigen rail: jassen, boven, onder, schoenen en
  accessoires. Er hangt meteen een voorstel voor het weer en waar je heen gaat. Zet vast wat moet blijven, schuif
  zelf, of tik op Verras me. De rode draad en de score laten zien hoe goed het past.
- **Zeg het in je eigen woorden.** Tik bovenaan op de dag en typ (of dicteer) wat je gaat doen: "morgen een feest, zonder
  zwart", "iets warmers", "niet die jas", "mijn grijze trui zit in de was". Dat begrijpt de telefoon zelf, zonder internet en zonder taalmodel.
- **Dit doe ik aan.** Een tik noteert wat je draagt; voor morgen legt dezelfde knop je kleren klaar. Wat in de was zit komt
  niet in een voorstel. Bij Outfits staat wat je bewaarde en, onder Gedragen, wat je per dag aanhad.
- **Je kast in de balk onderin.** Start, Kast, toevoegen, Outfits en Shoppen. Het rek open je met de grote knop op Start. Jouw gegevens zitten achter het poppetje rechtsboven.
- **Shoppen.** Een eigen tabblad voor als je in de winkel staat of online kijkt. Scan het label, maak een foto, plak een link of typ
  de stijlcode (zoals DD1391-100), en het stuk hangt op proef. Closeth legt het naast je eigen kleren en zegt
  Doen, Twijfel, Laat maar hangen of Heb je al zoiets, met hoeveel van je stukken het samengaat, de mooiste outfit ermee en
  wat alles op proef samen kost. Het oordeel komt van het eigen pasmodel, niet van een taalmodel.
- **Kleding die je al hebt.** Achter de plus in de balk onderin zoek je bij heel veel winkels tegelijk naar wat er al in je
  kast hangt. Tik op een stuk en Closeth zoekt de mooiste losse productfoto, knipt en strijkt die, en hangt hem op.
- **Elke stof gedraagt zich anders.** Elk stuk heeft een stof (denim, brei, leer, satijn en nog negen). Die bepaalt hoe het
  gestreken wordt, hoe het aan de hanger zwaait en hoe stijf het in 3D valt. Klopt hij niet, dan kies je hem zelf bij Bewerk.
- **Eigen foto's.** Klik door met de camera, of kies een stapel foto's: elke foto is een nieuw stuk. Uitknippen,
  strijken en herkennen gaat op de achtergrond, met een eigen neuraal netwerk. Ligt een stuk op zijn kant, dan draait
  Closeth het rechtop. Draag je het stuk op de foto, dan neemt Closeth alleen het stuk dat er helemaal op staat: van een
  schoen aan je voet dus de schoen, niet je broek. Bedoelde je een ander stuk, dan tik je dat bij het stuk aan.
- **Een betere foto.** Is een foto niet mooi genoeg, tik dan bij het stuk op Foto verbeteren. Closeth zoekt met je foto hetzelfde
  stuk bij winkels. Staat hij er niet bij, dan kan het ook met Google.
  Zit er nog iets aan vast, zoals een sok in je schoen, tik dan op Veeg iets weg en veeg het met je vinger weg.

- `mobile/`: Expo (React Native) app
- `supabase/`: databaseschema (met RLS), storage-buckets en edge functions
- `ml/`: training van de eigen modellen (herkennen, uitknippen, passen)
- `tailor/`: de kleermaker, die van een foto een kledingstuk in 3D maakt. In de app zit hij achter de knop **3D** (bij het rek, een outfit en elk stuk). Hij wordt pas geladen als je daarop tikt.
- `docs/ARCHITECTUUR.md`: technologiekeuze, kosten en schaalbaarheid

## Snelste manier (Windows): één bestand

1. Download deze repository: op GitHub **Code → Download ZIP** (branch `claude/focused-allen-d7w19i`), en pak hem uit.
2. Dubbelklik op **`setup.cmd`**.

Het script regelt alles en herstelt zelf de bekende problemen:

- Het installeert Node.js als dat nodig is.
- Het logt je in bij Supabase en kiest of maakt je project.
- Het maakt de database en de opslag aan, en controleert of dat echt gelukt is.
- Het uploadt de serverfuncties, schrijft de app-configuratie en installeert alles.
- Daarna start het de app; scan de QR-code met **Expo Go** op je telefoon.

Het vraagt alleen om je Supabase-login (in de browser) en je databasewachtwoord.
Gaat er iets mis dat het niet zelf kan oplossen, dan staat alles in `setup-log.txt`.

Opties: `setup.cmd -Tunnel` als je telefoon de computer niet kan bereiken,
`setup.cmd -NoStart` om alleen in te stellen.

## Op je iPhone, zonder computer

Closeth staat ook als webapp online. Open het adres in **Safari**, tik op het deelknopje en kies
**Zet op beginscherm**. Daarna opent hij als een gewone app, met eigen icoon en zonder adresbalk. Log in ná het
toevoegen: Safari en de app op je beginscherm onthouden dat apart.

Zelf online zetten kan gratis bij Vercel: kies `mobile` als hoofdmap en vul `EXPO_PUBLIC_SUPABASE_URL` en
`EXPO_PUBLIC_SUPABASE_ANON_KEY` in. De rest staat in `mobile/vercel.json`. Alleen trillen en bladeren in een winkel
binnen de app doen het in deze versie niet; met Expo Go wel.

## Gratis gebruiken (persoonlijk)

Closeth draait voor eigen gebruik volledig gratis:

| Onderdeel | Gratis via | Let op |
|---|---|---|
| Database, login, opslag, serverfuncties | Supabase Free | 500 MB database, 1 GB foto's (±4.000 kledingstukken). Het project pauzeert na 7 dagen zonder gebruik; hervat het met één klik in het dashboard. |
| App op je telefoon | Expo Go (App Store / Play Store) | Geen Apple-ontwikkelaarsaccount nodig. |
| Kleding herkennen | **Eigen neuraal netwerk (CNN)** in de serverfunctie | Geen sleutel of quotum, en je foto's gaan nergens anders heen. Zie `ml/README.md`. |
| Kleding uitknippen en strijken | **Eigen model** in de serverfunctie | Je kleding hangt los aan de rail, zonder kreukels. De gewone foto blijft bewaard. |
| Labels lezen | PP-OCRv6 en zxing, in de browser van je telefoon | Gratis en zonder sleutel. De eerste keer haalt hij zo'n 10 MB op, daarna staat het klaar. Licenties: `mobile/public/scan/v1/LICENTIES.md`. |
| Outfits beoordelen | **Eigen pasmodel** in de serverfunctie | Score, uitleg en een ruiltip uit je eigen kast. Zie `ml/README.md`. |
| Outfits bedenken | **Eigen pasmodel**, op dezelfde plek | Kijkt naar weer, gelegenheid, seizoen, wat je net droeg en je smaak. Een voorstel duurt een tiende seconde. |
| Winkels en links | Je telefoon opent de winkel zelf | De app leest alleen naam, merk, prijs en foto's van de productpagina die je bekijkt. |
| Zoeken op naam en met een foto | De productzoeker van Shopify | Gratis en zonder sleutel, bij alle winkels die op Shopify draaien. Zoek je met een foto, dan gaat die foto daarheen. Resultaten worden alleen getoond, niet bewaard; hang je iets op, dan leest de app de productpagina van de winkel zelf. Winkels als Zara, H&M en Zalando zitten er niet bij: daar werkt een link of schermafdruk. |
| Verder zoeken met een foto | Google Lens, in je eigen browser | Gratis en zonder sleutel. Google krijgt pas na je tik een link naar die ene foto, die tien minuten werkt. Met een `SERPAPI_KEY` staan de resultaten in de app zelf. |
| Ook bij Google Shopping zoeken | SerpApi (gratis: 250 zoekopdrachten per maand) | Alleen met een sleutel; niet nodig. |
| Tips voor wat er mist | Rekenregels op je eigen kast, of Gemini | |
| Virtueel passen | Publieke FASHN VTON 1.5 Space op Hugging Face, met IDM-VTON als reserve | Bovenstukken, jassen, broeken, rokken en jurken. Maak een gratis `HF_TOKEN` aan, want zonder is het tegoed vrijwel meteen op. De reserve kan alleen bovenstukken en jassen, en is alleen voor niet-commercieel gebruik. |
| Weer van vandaag | Open-Meteo, rechtstreeks vanaf je telefoon | Geen sleutel en geen toegang tot je locatie; je vult een woonplaats in. |
| Draaglogboek en smaak | Je eigen database | Noteer wat je draagt, en vind combinaties mooi, niet mooi of nooit samen. De voorstellen houden er rekening mee. |

**De gratis sleutels** vraagt `setup.cmd` je stap voor stap; je kunt ze ook overslaan.

- **Hugging Face (`HF_TOKEN`):** maak een token van het type Read op [huggingface.co/settings/tokens](https://huggingface.co/settings/tokens).
- **Gemini:** maak je aan op [aistudio.google.com/apikey](https://aistudio.google.com/apikey). Let op: Google kan gegevens uit de gratis tier gebruiken om zijn producten te verbeteren.
- **SerpApi:** maak je aan op [serpapi.com](https://serpapi.com/manage-api-key).

Wil je de hoogste kwaliteit, dan kun je ook een betaalde `ANTHROPIC_API_KEY` (Claude) instellen.

## Snel starten

### 1. Supabase

Maak een gratis project op [supabase.com](https://supabase.com). De Supabase CLI
hoef je niet te installeren: `npx` (onderdeel van Node.js) haalt hem
automatisch op. Voer de commando's uit in de hoofdmap van deze repository.

Inloggen (opent je browser):

```bash
npx supabase login
```

Koppelen aan je project (de project-ref staat in de URL van je dashboard: `supabase.com/dashboard/project/<project-ref>`). Je wordt om het databasewachtwoord gevraagd:

```bash
npx supabase link --project-ref <project-ref>
```

Database en opslag aanmaken in je online project (zonder `--remote` probeert de CLI een lokale database met Docker):

```bash
npx supabase db push --remote
```

Serverfuncties uploaden (zonder Docker):

```bash
npx supabase functions deploy classify-item cut-photo rate-outfit find-product shop-suggestions try-on --use-api
```

Alleen als je optionele sleutels wilt gebruiken:

```bash
cp supabase/functions/.env.example supabase/functions/.env
```

```bash
npx supabase secrets set --env-file supabase/functions/.env
```

Liever een vaste installatie? Op macOS kan dat met `brew install supabase/tap/supabase`,
op Windows met `scoop install supabase` (na `scoop bucket add supabase https://github.com/supabase/scoop-bucket.git`).
Daarna kun je overal `npx supabase` vervangen door `supabase`.

### 2. App

```bash
cd mobile && cp .env.example .env
```

Vul de project-URL en de anon key in (Supabase → Project Settings → API) en start de app:

```bash
npm install && npx expo start
```

Scan de QR-code met de Expo Go-app op je telefoon.

## Configuratie (secrets, allemaal optioneel)

Alle opties staan met uitleg in `supabase/functions/.env.example`. De belangrijkste:

| Secret | Standaard | Doel |
|---|---|---|
| `GEMINI_API_KEY` | leeg | Gratis AI voor tips over wat er mist |
| `OPENROUTER_API_KEY` | leeg | Gratis reserve als het Gemini-quotum op is |
| `ANTHROPIC_API_KEY` | leeg | Betaald (Claude), hoogste kwaliteit |
| `AI_PROVIDERS` | `gemini,openrouter,claude` | Volgorde waarin de AI-providers geprobeerd worden |
| `SERPAPI_KEY` | leeg | Echte producten zoeken, op naam en met een foto, in de app zelf (gratis: samen 250 per maand) |
| `TRYON_PROVIDER` | `hf` (gratis) | `fal` voor betaald FASHN v1.6, zonder wachtrij of quotum |
| `HF_TOKEN` | leeg | Gratis Hugging Face-token; nodig om meer dan een enkele keer te passen |
| `DAILY_SHOP_LIMIT` | `10` | Max. keer nieuwe tips per 24 uur |
| `DAILY_FIND_LIMIT` | `300` | Max. keer zoeken bij winkels per 24 uur |

Het aantal keer passen per dag staat per gebruiker in `profiles.daily_tryon_limit` (standaard 5).
