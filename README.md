# Closeth

AI-kledingkast voor iOS en Android. Voeg kledingstukken toe met een foto;
AI herkent categorie, seizoen, materiaal, kleur, patroon, formaliteit en
warmte. Stel zelf outfits samen of laat ze genereren, en pas ze virtueel op
een foto van jezelf.

- `mobile/`: Expo (React Native) app
- `supabase/`: databaseschema (met RLS), storage-buckets en edge functions
- `docs/ARCHITECTUUR.md`: technologiekeuze, kosten en schaalbaarheid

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

Maak een gratis project op [supabase.com](https://supabase.com). Installeer daarna de
[Supabase CLI](https://supabase.com/docs/guides/cli).

```bash
supabase link --project-ref <project-ref>
```

```bash
supabase db push
```

```bash
supabase functions deploy classify-item generate-outfits try-on
```

Alleen als je optionele sleutels wilt gebruiken:

```bash
cp supabase/functions/.env.example supabase/functions/.env
```

```bash
supabase secrets set --env-file supabase/functions/.env
```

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
