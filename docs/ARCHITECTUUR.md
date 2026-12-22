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
│    het toestel (≤1080px) │──────▶ │   classify-item   (eigen CNN)        │
│  - uploaden naar Storage │        │   generate-outfits ─▶ Claude         │
│                          │        │   try-on          ──▶ fal.ai FASHN   │
└──────────────────────────┘        └──────────────────────────────────────┘
```

API-sleutels (Anthropic, fal.ai) staan **alleen** als secrets in de edge
functions, nooit in de app. Alle database- en storage-toegang loopt via Row
Level Security: ook de edge functions handelen namens de ingelogde gebruiker,
dus een gebruiker kan nooit bij andermans kleding of foto's.

## Gratis modus (huidige standaard)

Voor persoonlijk gebruik kost Closeth niets. Zonder `ANTHROPIC_API_KEY` vul je
de kenmerken van een stuk zelf in en genereert een regelgebaseerde generator
(`supabase/functions/_shared/rules.ts`) de outfits. Virtueel passen gebruikt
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
- `_shared/rules.ts` telt dit op bij het oordeel van het pasmodel. "Nooit samen" sluit een combinatie altijd uit, ook als een AI hem bedenkt.

## AI-providers en terugval

Herkennen, uitknippen en strijken gebeurt in één verzoek: `classify-item` bewaart naast de kenmerken een
PNG met doorzichtige achtergrond (`cutout_path`) en een korte getallenrij voor het pasmodel
(`fit_vector`). `rate-outfit` vult dat aan voor oudere stukken en beoordeelt outfits.

Kleding herkennen doet een eigen neuraal netwerk in `classify-item`, zonder externe
dienst (zie `ml/README.md`). Outfits en winkelideeën lopen via één laag (`supabase/functions/_shared/ai.ts`). De
providers worden op volgorde geprobeerd; faalt er één, bijvoorbeeld omdat het
quotum op is, dan volgt de volgende:

1. **Google Gemini (gratis tier).** Closeth kiest automatisch het nieuwste Flash-Lite-model, omdat dat het ruimste gratis quotum heeft. Via `responseJsonSchema` komt het antwoord gegarandeerd in de juiste structuur terug.
2. **OpenRouter (gratis modellen).** `openrouter/free` kiest zelf een beschikbaar gratis model.
3. **Claude (betaald).** Structured outputs voor de hoogste kwaliteit.
4. **Geen AI.** Je vult de kenmerken zelf in en de regelgenerator maakt de outfits.

Gratis modellen schrijven waarden soms net anders ("Lente" in plaats van
"spring"). Een normalisatiestap zet dat om voordat het antwoord wordt gecontroleerd.

## Online winkelsuggesties

`shop-suggestions` werkt in drie stappen:

1. De AI (of een simpele regel) bedenkt welke stukken je kast het meest aanvullen.
2. SerpApi Google Shopping zoekt per idee een echt product, met foto, prijs, winkel en link.
3. Elk product wordt opgeslagen als kledingstuk met `owned = false`, inclusief foto.

Daardoor werken outfits maken (`generate-outfits` met `anchor_item_id`) en
virtueel passen zonder extra code. Oude suggesties die in geen enkele outfit
zitten, worden bij elke nieuwe zoekopdracht opgeruimd. Zonder `SERPAPI_KEY` krijg
je een zoeklink naar Google Shopping, maar geen foto, en dus ook geen passen.

## Keuzes en waarom

| Laag | Keuze | Waarom | Alternatieven |
|---|---|---|---|
| Frontend | **React Native + Expo (SDK 58), Expo Router** | Eén TypeScript-codebase voor iOS en Android (en web). Builds in de cloud via EAS, dus geen Mac nodig voor iOS-builds. Updates zonder nieuwe store-review via `eas update`. | Flutter (andere taal), native Swift/Kotlin (twee codebases) |
| Backend | **Supabase** (Postgres, Auth, Storage, Edge Functions) | Geen kosten per lees/schrijf-actie, zoals bij Firebase. Gratis tier om te starten, Pro $25/mnd inclusief 100k MAU. Gewone Postgres: geen lock-in, later zelf te hosten. | Firebase (wordt duur bij veel reads), Convex, eigen server op Fly/Render |
| Kleding herkennen | **Eigen CNN (MobileNetV3)** in de serverfunctie | Geen kosten per foto, geen quotum, privé. Ziet minder dan een groot model: geen merk of stijl, en materiaal alleen als het duidelijk is. | Gemini of Claude vision (meer details, wel een sleutel en externe verwerking) |
| Outfits | **Gemini/OpenRouter (gratis) of Claude**, optioneel | Structured outputs geven gegarandeerd geldige JSON. Outfitgeneratie redeneert over seizoen, formaliteit en kleurharmonie. | Alleen de regelgenerator |
| Virtueel passen | **Gratis: FASHN VTON 1.5 Space (Hugging Face), met IDM-VTON als reserve**. Betaald: **FASHN v1.6 via fal.ai** | Gratis variant voor persoonlijk gebruik. FASHN is commercieel bruikbaar, past ook onderstukken en jurken, en heeft geen eigen GPU nodig. | Replicate IDM-VTON (~$0,02), Google Virtual Try-On op fal, Kling Kolors (~$0,07) |

## Kosten per gebruiker (indicatie)

Aannames: foto's worden op het toestel verkleind tot ~1024 px (±1.900
beeld-tokens). Kast van 100 stukken. Prijzen november 2026.

| Actie | Claude Opus 5.5 (instelbaar) | Claude Haiku 5.5 (standaard) |
|---|---|---|
| Kledingstuk herkennen | $0 (eigen CNN) | $0 (eigen CNN) |
| 3 outfits genereren | ≈ $0,05–0,08 | ≈ $0,002 |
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
- **AI-kosten onder controle:** rate limits per gebruiker via `ai_usage` (alleen insert/select voor de gebruiker, dus niet te omzeilen). De kast staat als prompt-cache-blok in het verzoek, zodat herhaalde generaties goedkoper zijn.
- **Later uit te breiden:** try-on asynchroon maken met de fal-queue en een webhook (de gebruiker hoeft niet te wachten), embeddings voor "vergelijkbare stukken", weer-API voor automatische outfitsuggesties, en een betaald abonnement met hogere try-on-limieten (bijv. RevenueCat).

## Bronnen

- Supabase-prijzen: https://supabase.com/pricing
- Supabase vs Firebase (kosten bij schaal): https://www.getmonetizely.com/articles/supabase-vs-firebase-which-baas-pricing-model-actually-saves-you-money-2cc4f
- Try-on-API's vergeleken: https://fal.ai/learn/tools/best-virtual-try-on-apis-2026 en https://innvesti.com/reports/best-virtual-try-on-apis-developers-2026/
- FASHN op fal: https://fal.ai/models/fal-ai/fashn/tryon/v1.6
