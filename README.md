# Closeth

AI-kledingkast voor iOS en Android. Voeg kledingstukken toe met een foto;
AI herkent categorie, seizoen, materiaal, kleur, patroon, formaliteit en
warmte. Stel zelf outfits samen of laat ze genereren, en pas ze virtueel op
een foto van jezelf.

- `mobile/`: Expo (React Native) app
- `supabase/`: databaseschema (met RLS), storage-buckets en edge functions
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

## Gratis gebruiken (persoonlijk)

Closeth draait voor eigen gebruik volledig gratis:

| Onderdeel | Gratis via | Let op |
|---|---|---|
| Database, login, opslag, serverfuncties | Supabase Free | 500 MB database, 1 GB foto's (±4.000 kledingstukken). Het project pauzeert na 7 dagen zonder gebruik; hervat het met één klik in het dashboard. |
| App op je telefoon | Expo Go (App Store / Play Store) | Geen Apple-ontwikkelaarsaccount nodig. |
| Kenmerken van kleding | Zelf invullen in de app | Automatisch herkennen kan met een Claude-sleutel (zie onder). |
| Outfits genereren | Ingebouwde regelgenerator | Kijkt naar seizoen, formaliteit, warmte en kleurcombinaties. |
| Virtueel passen | Publieke IDM-VTON Space op Hugging Face | Alleen bovenstukken en jassen. Kan druk zijn of een dagquotum hebben; een gratis `HF_TOKEN` geeft meer quotum. Licentie alleen voor niet-commercieel gebruik. |

**Optioneel, bijna gratis:** met een `ANTHROPIC_API_KEY` herkent Claude Haiku 5.5 je
kleding automatisch (rond $0,0005 per stuk, dus 200 stukken ≈ $0,10) en stelt
AI de outfits samen. Hiervoor moet je wel tegoed kopen bij Anthropic.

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
npx supabase functions deploy classify-item generate-outfits try-on --use-api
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

| Secret | Standaard | Doel |
|---|---|---|
| `ANTHROPIC_API_KEY` | leeg (gratis modus) | Automatisch herkennen en AI-outfits |
| `CLAUDE_MODEL` | `claude-haiku-5-5` | Bijv. `claude-opus-5-5` voor de hoogste kwaliteit (duurder) |
| `TRYON_PROVIDER` | `hf` (gratis) | `fal` voor betaald FASHN, ook broeken, rokken en jurken |
| `HF_TOKEN` | leeg | Gratis Hugging Face-token voor meer pas-quotum |
| `FAL_KEY` | leeg | Alleen nodig bij `TRYON_PROVIDER=fal` |
| `DAILY_CLASSIFY_LIMIT` | `100` | Max. classificaties per gebruiker per 24 uur |
| `DAILY_GENERATE_LIMIT` | `30` | Max. AI-generaties per gebruiker per 24 uur |

Het aantal keer passen per dag staat per gebruiker in `profiles.daily_tryon_limit` (standaard 5).
