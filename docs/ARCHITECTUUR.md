# Closeth – architectuur en technologiekeuze

Doel: een mobiele AI-kledingkast die **goedkoop start** (≈ €0 tot de eerste
gebruikers) en **zonder herbouw doorschaalt** naar tienduizenden gebruikers.

## Overzicht

```
┌──────────────────────────┐        ┌──────────────────────────────────────┐
│  Mobiele app (Expo / RN) │        │              Supabase                │
│  iOS · Android · (web)   │──JWT──▶│  Auth  ·  Postgres + RLS  ·  Storage │
│                          │        │                                      │
│  - foto's verkleinen op  │        │  Edge Functions (Deno)               │
│    het toestel (≤1280px) │──────▶ │   classify-item   (eigen CNN)        │
│  - uploaden naar Storage │        │     └▶ cut-photo  (knippen, strijken)│
│  - winkelpagina's lezen  │        │   rate-outfit     (eigen pasmodel)   │
│                          │        │   find-product, shop-suggestions     │
│                          │        │   try-on          ──▶ FASHN          │
└──────────────────────────┘        └──────────────────────────────────────┘
```

API-sleutels (Anthropic, fal.ai) staan **alleen** als secrets in de edge
functions, nooit in de app. Alle database- en storage-toegang loopt via Row
Level Security: ook de edge functions handelen namens de ingelogde gebruiker,
dus een gebruiker kan nooit bij andermans kleding of foto's.

## Gratis modus (huidige standaard)

Voor persoonlijk gebruik kost Closeth niets, en er is geen enkele sleutel nodig: herkennen,
uitknippen, outfits bedenken en beoordelen doen eigen modellen. Virtueel passen gebruikt
standaard de publieke FASHN VTON 1.5 Space op Hugging Face (`TRYON_PROVIDER=hf`).

- Die Space past bovenstukken, jassen, broeken, rokken en jurken (Apache 2.0).
- Is het tegoed op, dan neemt de IDM-VTON Space bovenstukken en jassen over. Lukt een stuk niet, dan zie je wat wel gelukt is.
- Beide draaien op gedeelde gratis GPU's, dus soms is het wachten of is je dagquotum op.
- De licentie van IDM-VTON (CC BY-NC-SA) staat geen commercieel gebruik toe.

Ga je de app ooit aanbieden aan anderen, schakel dan over op `TRYON_PROVIDER=fal`.

## Dagelijks gebruik

- **Draaglogboek** (`wears`): een regel per stuk per dag. Een trigger houdt `times_worn` en `last_worn` op het kledingstuk bij.
- **Smaak** (`taste`): mooi, niet mooi of nooit samen, per combinatie. `_shared/taste.ts` maakt er punten per paar van; favoriete outfits tellen als mooi.
- **Weer**: de telefoon haalt de gevoelstemperatuur op bij Open-Meteo en stuurt alleen graden en een omschrijving mee.
- `_shared/fit/suggest.ts` telt dit op bij het oordeel van het pasmodel. "Nooit samen" sluit een combinatie altijd uit.

## Outfits kiezen

`rate-outfit` heeft een stand `suggest`: die stelt outfits samen rond de stukken die je hebt vastgezet.

1. Elk stuk krijgt punten voor vandaag: gelegenheid, gevoelstemperatuur, regen, seizoen en of je het net droeg.
2. Daarna worden bovenstukken met onderstukken gecombineerd, en de beste daarvan met schoenen en een jas. Het pasmodel geeft elke combinatie een score.
3. Een accessoire komt er alleen bij als de outfit er beter van wordt.

De app vraagt er vijf tegelijk en bewaart er niets van; pas bij Bewaar outfit komt er een regel in de database.
Zo ligt het volgende voorstel altijd klaar.

## Kleding ophangen

`mobile/src/lib/intake.ts` is een rij die los van de schermen doorloopt, met twee stukken tegelijk. Per stuk: foto's
verkleinen en uploaden, regel aanmaken, `classify-item` aanroepen. Sluit je de app halverwege, dan staat het stuk nog op
`pending` en gaat het de volgende keer verder.

## In de browser en op het beginscherm

Dezelfde code draait als webapp (`npm run build:web`, instellingen in `mobile/vercel.json`). Wat daar anders is,
staat in de bestanden die eindigen op `.web.ts` of `.web.tsx`:

- `alert.web.ts` en `AlertHost.web.tsx`: vragen en meldingen als lade van onderen; `Alert` van React Native doet in een browser niets.
- `camera.web.ts`: vraagt een scherp beeld, want Safari geeft uit zichzelf 640 bij 480.
- `shrink.web.ts`: verkleint een foto in één keer, want een grote iPhonefoto past in Safari niet op een canvas.
- `storage.ts` onthoudt de adressen van foto's 30 dagen, zodat de browser je kast niet steeds opnieuw ophaalt.
- Trillen en bladeren in een winkel binnen de app kan een browser niet; winkels gaan ernaast open.

### Zo staat Start er snel

- `scripts/voorladen.mjs` zet na het bouwen in `index.html` wat Start nodig heeft (drie stukjes code, drie letters, de verbinding
  met Supabase). De browser haalt dat dan tegelijk op in plaats van na elkaar.
- `auth.tsx` wacht niet op de server. Je login geldt een uur, dus bij de eerste keer openen op een dag moet hij ververst worden;
  dat gebeurt terwijl je kast er al staat. Heb je geen bereik, dan blijf je ingelogd en zie je wat de app nog wist (`keep.ts`).
- Uitsneden zijn WebP (`_shared/cnn/webp.ts`), ruim vijf keer zo licht als de PNG's van eerder.

Gemeten op een 4x vertraagde processor met 4G, het midden van drie keer: eerste keer op een dag van 1,37 naar 0,92 seconde tot je de knoppen
ziet, helemaal nieuw van 2,05 naar 1,91. Zonder bereik bleef het scherm leeg; nu staat Start er meteen.

### Zo wordt de server snel wakker

Een functie die twintig tot vijfenveertig seconden niets te doen heeft, valt in slaap. Wakker een outfit bedenken duurde op de
server in Ierland een kwart seconde, na een korte stilte een tot anderhalve seconde en de eerste keer op een dag ruim twee.

- Elke functie laadt alleen wat ze zelf gebruikt. `rate-outfit` laadt geen netwerken voor foto's meer: moet er een foto opnieuw
  bekeken worden, dan vraagt hij dat aan `classify-item` (`_shared/fit/fresh.ts`). De taalmodellen (`deps_ai.ts`), het lezen
  van foto's (`deps_photo.ts`) en de gewichten (`cnn/namer.ts` en de andere netwerken) staan apart. Opstarten kost zo minder
  rekentijd, hier gemeten: `rate-outfit` van 310 naar 100 ms, `cut-photo` van 240 naar 120, `classify-item` van 310 naar 220. Die tijd
  gaat van dezelfde twee seconden af.
- De app maakt `classify-item` en `cut-photo` alvast wakker als je een foto kiest en als hij uploadt (`wakeEyes` in `api.ts`).
- Nakijken wie je bent en je kleding lezen gebeurt tegelijk (`whenSure` in `_shared/supabase.ts`); RLS bewaakt de gegevens zelf.
- De browser onthoudt twee uur dat hij de functies mag aanroepen, dat scheelt bij elk verzoek een keer heen en weer.
- Verandert alleen het uitknippen (`CUT_VERSION`), dan blijft de oude getallenrij meetellen. Eerst viel een stuk uit de
  beoordeling tot het opnieuw bekeken was, en waren de voorstellen zolang slechter.

## AI-providers en terugval

Een foto gaat door twee functies, want de gratis server stopt een functie na twee seconden rekentijd en alles samen
paste daar niet betrouwbaar in. `classify-item` herkent het stuk en vindt de omtrek; die stuurt hij naar `cut-photo`,
die knipt, strijkt en recht hangt. Je krijgt de kenmerken, een PNG met doorzichtige achtergrond (`cutout_path`) en een
korte getallenrij voor het pasmodel (`fit_vector`). Raakt de rekentijd toch op (status 546), dan proberen de functie en
de app het vanzelf opnieuw. `rate-outfit` vult dit aan voor oudere stukken en beoordeelt outfits.

Kleding herkennen doet een eigen neuraal netwerk in `classify-item`, zonder externe
dienst (zie `ml/README.md`). Alleen de tips voor wat er in je kast mist kunnen een taalmodel gebruiken
(`supabase/functions/_shared/ai.ts`). De providers worden op volgorde geprobeerd; faalt er één, bijvoorbeeld omdat
het quotum op is, dan volgt de volgende:

1. **Google Gemini (gratis tier).** Closeth kiest automatisch het nieuwste Flash-Lite-model, omdat dat het ruimste gratis quotum heeft. Via `responseJsonSchema` komt het antwoord gegarandeerd in de juiste structuur terug.
2. **OpenRouter (gratis modellen).** `openrouter/free` kiest zelf een beschikbaar gratis model.
3. **Claude (betaald).** Structured outputs voor de hoogste kwaliteit.
4. **Geen AI.** Rekenregels kijken welke basisstukken je nog niet hebt en met hoeveel van je eigen kleren ze samengaan.

Gratis modellen schrijven waarden soms net anders ("Lente" in plaats van
"spring"). Een normalisatiestap zet dat om voordat het antwoord wordt gecontroleerd.

## Kleding van buiten de app

Drie wegen, die allemaal uitkomen bij dezelfde ophangrij:

1. **Bladeren in de winkel** (`shop/browse`). De app opent de echte webwinkel. Een klein script leest alleen de titel, de kenmerken en de productgegevens (schema.org) van de pagina die je bekijkt; `lib/product.ts` haalt daar naam, merk, kleur, prijs en foto's uit.
2. **Een link plakken.** De telefoon leest de pagina zelf. Laat de winkel dat niet toe, dan opent de app hem gewoon als bij 1.
3. **Zoeken op naam.** Met `SERPAPI_KEY` komen de resultaten in de app; anders opent Google Shopping in de app.

Waarom vanaf de telefoon? Van twaalf geteste winkels weigerden de meeste verzoeken van een server (403 of 429). We omzeilen
dat niet; een gewone browser op je eigen telefoon mag er wel in. `find-product` is er voor de webversie, voor zoeken en als
reserve voor productfoto's. Die functie opent alleen openbare https-adressen en volgt doorverwijzingen stap voor stap.

Een stuk op proef is een gewoon kledingstuk met `owned = false`. Daardoor werken uitknippen, het rek, de score en
virtueel passen zonder extra code. De naam van het product helpt bij het herkennen (`_shared/title.ts`): staat er "merino
coltrui", dan hoeft het netwerk de stof niet te raden.

## Keuzes en waarom

| Laag | Keuze | Waarom | Alternatieven |
|---|---|---|---|
| Frontend | **React Native + Expo (SDK 58), Expo Router** | Eén TypeScript-codebase voor iOS en Android (en web). Builds in de cloud via EAS, dus geen Mac nodig voor iOS-builds. Updates zonder nieuwe store-review via `eas update`. | Flutter (andere taal), native Swift/Kotlin (twee codebases) |
| Backend | **Supabase** (Postgres, Auth, Storage, Edge Functions) | Geen kosten per lees/schrijf-actie, zoals bij Firebase. Gratis tier om te starten, Pro $25/mnd inclusief 100k MAU. Gewone Postgres: geen lock-in, later zelf te hosten. | Firebase (wordt duur bij veel reads), Convex, eigen server op Fly/Render |
| Kleding herkennen | **Eigen CNN (MobileNetV3)** in de serverfunctie | Geen kosten per foto, geen quotum, privé. Ziet minder dan een groot model: geen merk of stijl, en materiaal alleen als het duidelijk is. | Gemini of Claude vision (meer details, wel een sleutel en externe verwerking) |
| Outfits | **Eigen pasmodel** plus rekenregels | Geen kosten, geen quotum, antwoord in een tiende seconde, en het kan uitleggen welk paar wringt. | Een taalmodel (trager, ziet de kleren zelf niet) |
| Virtueel passen | **Gratis: FASHN VTON 1.5 Space (Hugging Face), met IDM-VTON als reserve**. Betaald: **FASHN v1.6 via fal.ai** | Gratis variant voor persoonlijk gebruik. FASHN is commercieel bruikbaar, past ook onderstukken en jurken, en heeft geen eigen GPU nodig. | Replicate IDM-VTON (~$0,02), Google Virtual Try-On op fal, Kling Kolors (~$0,07) |

## Kosten per gebruiker (indicatie)

Aannames: foto's worden op het toestel verkleind tot ~1024 px (±1.900
beeld-tokens). Kast van 100 stukken. Prijzen november 2026.

| Actie | Claude Opus 5.5 (instelbaar) | Claude Haiku 5.5 (standaard) |
|---|---|---|
| Kledingstuk herkennen | $0 (eigen CNN) | $0 (eigen CNN) |
| Outfits bedenken en beoordelen | $0 (eigen model) | $0 (eigen model) |
| Virtueel passen (per kledingstuk-laag) | gratis (HF Space) of $0,075 (fal FASHN) | idem |

**Bij de betaalde fal-provider is virtueel passen verreweg de grootste kostenpost.** Een outfit met
onderstuk, bovenstuk en jas betekent 3 renders, dus ≈ $0,23. Daarom:

- staat er een daglimiet in de database (`profiles.daily_tryon_limit`, standaard 5);
- worden schoenen en accessoires niet gerenderd;
- wordt elk resultaat opgeslagen, zodat dezelfde outfit niet opnieuw betaald hoeft te worden.

**Model wisselen:** het Claude-model is in te stellen met de secret
`CLAUDE_MODEL`. Standaard staat Haiku 5.5 (goedkoopst). Met `claude-opus-5-5`
krijg je de hoogste kwaliteit, maar zijn de AI-kosten ruwweg 40× hoger.

### Infrastructuur

| Fase | Supabase | Overig |
|---|---|---|
| Ontwikkelen / beta | Free: 500 MB DB, 1 GB storage, 50k MAU (project pauzeert na 1 week inactiviteit) | Expo/EAS free tier |
| Lancering | Pro $25/mnd: 8 GB DB, 100 GB storage, 250 GB egress, 100k MAU | Apple Developer $99/jaar, Google Play $25 eenmalig |
| Groei | + storage $0,021/GB, egress $0,09/GB boven de bundel | EAS Production indien veel builds |

Opslag: ±250 KB per kledingstukfoto, dus 100 stukken is ±25 MB per
gebruiker. 100 GB is genoeg voor ±4.000 gebruikers met een volle kast.

## Schaalbaarheid

- **Database:** indexes op `(user_id, created_at)`, `category` en GIN op `seasons`. RLS-policies filteren op `user_id`. Supabase-compute is op te schalen zonder codewijziging.
- **Edge Functions:** stateless en horizontaal geschaald door Supabase. Lange try-on-calls (20–60 s) blijven binnen de limiet van 150 s (Free) of 400 s (Pro).
- **AI-kosten onder controle:** rate limits per gebruiker via `ai_usage` (alleen insert/select voor de gebruiker, dus niet te omzeilen). Alleen tips en zoeken bij winkels tellen mee; de eigen modellen kosten niets.
- **Later uit te breiden:** try-on asynchroon maken met de fal-queue en een webhook (de gebruiker hoeft niet te wachten), embeddings voor "vergelijkbare stukken" en een betaald abonnement met hogere try-on-limieten (bijv. RevenueCat).

## Bronnen

- Supabase-prijzen: https://supabase.com/pricing
- Supabase vs Firebase (kosten bij schaal): https://www.getmonetizely.com/articles/supabase-vs-firebase-which-baas-pricing-model-actually-saves-you-money-2cc4f
- Try-on-API's vergeleken: https://fal.ai/learn/tools/best-virtual-try-on-apis-2026 en https://innvesti.com/reports/best-virtual-try-on-apis-developers-2026/
- FASHN op fal: https://fal.ai/models/fal-ai/fashn/tryon/v1.6
