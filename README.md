# Closeth

AI-kledingkast voor iOS en Android. Voeg kledingstukken toe met een foto;
AI herkent categorie, seizoen, materiaal, kleur, patroon, formaliteit en
warmte. Stel zelf outfits samen of laat ze genereren, en pas ze virtueel op
een foto van jezelf.

- `mobile/`: Expo (React Native) app
- `supabase/`: databaseschema (met RLS), storage-buckets en edge functions
- `docs/ARCHITECTUUR.md`: technologiekeuze, kosten en schaalbaarheid

## Snel starten

### 1. Supabase

Maak een project op [supabase.com](https://supabase.com). Installeer daarna de
[Supabase CLI](https://supabase.com/docs/guides/cli).

```bash
supabase link --project-ref <project-ref>
```

```bash
supabase db push
```

```bash
cp supabase/functions/.env.example supabase/functions/.env
```

Vul `ANTHROPIC_API_KEY` en `FAL_KEY` in `supabase/functions/.env` in, en zet ze als secrets:

```bash
supabase secrets set --env-file supabase/functions/.env
```

```bash
supabase functions deploy classify-item generate-outfits try-on
```

### 2. App

```bash
cd mobile && cp .env.example .env
```

Vul de project-URL en de anon key in (Supabase → Project Settings → API) en start de app:

```bash
npm install && npx expo start
```

Expo Go werkt voor ontwikkelen. Voor store-builds:

```bash
npx eas-cli@latest build --platform all
```

## AI-configuratie

| Secret | Standaard | Doel |
|---|---|---|
| `ANTHROPIC_API_KEY` | – | Classificatie en outfitgeneratie (Claude) |
| `FAL_KEY` | – | Virtueel passen (FASHN via fal.ai) |
| `CLAUDE_MODEL` | `claude-opus-5-5` | Bijv. `claude-haiku-5-5` voor ±40× lagere AI-kosten |
| `DAILY_CLASSIFY_LIMIT` | `100` | Max. classificaties per gebruiker per 24 uur |
| `DAILY_GENERATE_LIMIT` | `30` | Max. outfitgeneraties per gebruiker per 24 uur |

Het aantal keer passen per dag staat per gebruiker in `profiles.daily_tryon_limit` (standaard 5).
