<#
  Closeth - alles-in-een setup voor Windows.

  Gebruik: dubbelklik op setup.cmd (of: powershell -ExecutionPolicy Bypass -File setup.ps1)

  Wat dit script doet, en zelf herstelt als het misgaat:
    1. Zoekt de projectbestanden (downloadt ze van GitHub als ze ontbreken)
    2. Controleert Node.js (installeert via winget als het ontbreekt)
    3. Logt in bij Supabase en koppelt je project
    4. Maakt de database en opslag aan, en controleert of dat echt gelukt is
    5. Uploadt de serverfuncties en controleert ze
    6. Schrijft mobile\.env met je projectgegevens
    7. Installeert de app en start hem (scan de QR-code met Expo Go)

  Opties:
    -ProjectRef <ref>   project-ref opgeven (anders wordt hij gezocht)
    -Tunnel             Expo via tunnel starten (als je telefoon de computer niet kan bereiken)
    -NoStart            alles instellen maar de app niet starten

  Alles wordt gelogd in setup-log.txt. Lukt iets niet, stuur dat bestand mee.
#>
param(
  [string]$ProjectRef,
  [switch]$Tunnel,
  [switch]$NoStart
)

$ErrorActionPreference = 'Continue'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$env:SUPABASE_YES = '1'
try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch {}

$GitHubRepo   = 'GuusArts/Closeth'
$GitHubBranch = 'claude/focused-allen-d7w19i'
$Migration    = '20261120000000'
$Functions    = @('classify-item', 'generate-outfits', 'try-on', 'shop-suggestions', 'rate-outfit')

# ---------------------------------------------------------------------------
# Hulpfuncties
# ---------------------------------------------------------------------------
$script:StepNo = 0
function Step($msg) { $script:StepNo++; Write-Host ""; Write-Host "[$script:StepNo] $msg" -ForegroundColor Cyan }
function Ok($msg)   { Write-Host "    OK  $msg" -ForegroundColor Green }
function Info($msg) { Write-Host "    ..  $msg" -ForegroundColor Gray }
function Warn($msg) { Write-Host "    !!  $msg" -ForegroundColor Yellow }
function Fail($msg) {
  Write-Host ""
  Write-Host "    XX  $msg" -ForegroundColor Red
  Write-Host ""
  Write-Host "Setup is gestopt. Het volledige log staat in: $script:LogFile" -ForegroundColor Red
  try { Stop-Transcript | Out-Null } catch {}
  Read-Host "Druk op Enter om af te sluiten"
  exit 1
}

# Voert 'npx supabase ...' uit, toont de uitvoer en geeft code + tekst terug.
function Supa {
  param([Parameter(ValueFromRemainingArguments = $true)][string[]]$SupaArgs)
  Info ("supabase " + ($SupaArgs -join ' '))
  $lines = & npx --yes supabase @SupaArgs 2>&1 | ForEach-Object {
    $s = "$_"; Write-Host "        $s" -ForegroundColor DarkGray; $s
  }
  return [pscustomobject]@{ Code = $LASTEXITCODE; Out = ($lines -join "`n") }
}

# Zoals Supa, maar zonder uitvoer te tonen of te loggen (voor geheime sleutels).
function SupaQuiet {
  param([Parameter(ValueFromRemainingArguments = $true)][string[]]$SupaArgs)
  Info ("supabase " + ($SupaArgs -join ' ') + "  (uitvoer verborgen)")
  $lines = & npx --yes supabase @SupaArgs 2>&1 | ForEach-Object { "$_" }
  return [pscustomobject]@{ Code = $LASTEXITCODE; Out = ($lines -join "`n") }
}

# Interactief (voor login en vragen van de CLI): geen uitvoer afvangen.
function SupaLive {
  param([Parameter(ValueFromRemainingArguments = $true)][string[]]$SupaArgs)
  Info ("supabase " + ($SupaArgs -join ' '))
  & npx --yes supabase @SupaArgs
  return $LASTEXITCODE
}

# Haalt het JSON-gedeelte uit CLI-uitvoer (er kunnen meldingen omheen staan).
function From-Json([string]$text) {
  $start = $text.IndexOf('['); $end = $text.LastIndexOf(']')
  if ($start -lt 0 -or $end -le $start) { return $null }
  try { return $text.Substring($start, $end - $start + 1) | ConvertFrom-Json } catch { return $null }
}

function Get-Projects {
  $projects = @()
  $r = Supa projects list --output-format json
  $items = From-Json $r.Out
  if ($r.Code -eq 0 -and $items) {
    foreach ($p in $items) {
      $ref = if ($p.ref) { $p.ref } elseif ($p.id) { $p.id } else { $null }
      if ($ref -match '^[a-z]{20}$') { $projects += [pscustomobject]@{ Ref = $ref; Name = "$($p.name)" } }
    }
    return [pscustomobject]@{ Code = 0; Projects = $projects }
  }
  # Terugval: tekstuitvoer. Kolommen: LINKED | ORG ID | REFERENCE ID | NAME | ...
  $r = Supa projects list
  foreach ($line in ($r.Out -split "`n")) {
    $m = @([regex]::Matches($line, '\b[a-z]{20}\b') | ForEach-Object { $_.Value })
    if ($m.Count -ge 2) { $projects += [pscustomobject]@{ Ref = $m[1]; Name = "$(($line -split '\|')[3])".Trim() } }
    elseif ($m.Count -eq 1) { $projects += [pscustomobject]@{ Ref = $m[0]; Name = '' } }
  }
  return [pscustomobject]@{ Code = $r.Code; Projects = $projects }
}

function Refresh-Path {
  $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' +
              [Environment]::GetEnvironmentVariable('Path', 'User')
}

function Test-ProjectRoot($dir) {
  return (Test-Path (Join-Path $dir "supabase\migrations\${Migration}_init.sql")) -and
         (Test-Path (Join-Path $dir "supabase\functions\try-on\index.ts")) -and
         (Test-Path (Join-Path $dir "mobile\package.json"))
}

# ---------------------------------------------------------------------------
# 1. Projectbestanden
# ---------------------------------------------------------------------------
$Root = $PSScriptRoot
if (-not $Root) { $Root = (Get-Location).Path }

$script:LogFile = Join-Path $Root 'setup-log.txt'
try { Start-Transcript -Path $script:LogFile -Force | Out-Null } catch {}

Write-Host "=============================================" -ForegroundColor Cyan
Write-Host "  Closeth setup" -ForegroundColor Cyan
Write-Host "=============================================" -ForegroundColor Cyan

Step "Projectbestanden zoeken"
if (Test-ProjectRoot $Root) {
  Ok "Gevonden in $Root"
} else {
  Warn "De projectbestanden staan niet naast dit script. Ik download ze van GitHub."
  $target = Join-Path $env:USERPROFILE 'Closeth'
  if (Test-ProjectRoot $target) {
    Ok "Er staat al een volledige kopie in $target"
  } else {
    if (Test-Path $target) {
      $backup = "$target-oud-$(Get-Date -Format yyyyMMddHHmmss)"
      Warn "$target is onvolledig; ik hernoem hem naar $backup"
      Rename-Item $target $backup
    }
    $zip = Join-Path $env:TEMP 'closeth.zip'
    $tmp = Join-Path $env:TEMP "closeth-$(Get-Random)"
    $url = "https://codeload.github.com/$GitHubRepo/zip/refs/heads/$GitHubBranch"
    try {
      Invoke-WebRequest -Uri $url -OutFile $zip -UseBasicParsing
      Expand-Archive -Path $zip -DestinationPath $tmp -Force
      $inner = Get-ChildItem $tmp -Directory | Select-Object -First 1
      Move-Item $inner.FullName $target
      Remove-Item $zip, $tmp -Recurse -Force -ErrorAction SilentlyContinue
    } catch {
      Fail "Downloaden van GitHub mislukt: $($_.Exception.Message). Controleer je internetverbinding."
    }
    if (-not (Test-ProjectRoot $target)) { Fail "De download is onvolledig. Probeer het opnieuw." }
    Ok "Gedownload naar $target"
  }
  $Root = $target
  try { Stop-Transcript | Out-Null } catch {}
  $script:LogFile = Join-Path $Root 'setup-log.txt'
  try { Start-Transcript -Path $script:LogFile -Append | Out-Null } catch {}
}
Set-Location $Root

# ---------------------------------------------------------------------------
# 2. Node.js
# ---------------------------------------------------------------------------
Step "Node.js controleren"
function Get-NodeMajor {
  $node = Get-Command node -ErrorAction SilentlyContinue
  if (-not $node) { return 0 }
  $v = (& node -v) -replace '^v', ''
  return [int]($v.Split('.')[0])
}
$major = Get-NodeMajor
if ($major -lt 20) {
  if ($major -eq 0) { Warn "Node.js is niet geinstalleerd." } else { Warn "Node.js $major is te oud (minimaal 20 nodig)." }
  if (Get-Command winget -ErrorAction SilentlyContinue) {
    Info "Node.js LTS installeren via winget (er kan een Windows-venster om toestemming vragen)..."
    & winget install -e --id OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements --silent
    Refresh-Path
    $major = Get-NodeMajor
  }
  if ($major -lt 20) {
    Start-Process 'https://nodejs.org/en/download'
    Fail "Installeer Node.js LTS via de geopende pagina en start dit script daarna opnieuw."
  }
}
Ok "Node.js $(& node -v)"

# ---------------------------------------------------------------------------
# 3. Supabase: inloggen en project kiezen
# ---------------------------------------------------------------------------
Step "Inloggen bij Supabase"
$list = Get-Projects
if ($list.Code -ne 0) {
  Warn "Nog niet ingelogd. Je browser opent zo; log in en kom terug naar dit venster."
  if ((SupaLive login) -ne 0) { Fail "Inloggen bij Supabase is mislukt." }
  $list = Get-Projects
  if ($list.Code -ne 0) { Fail "Na inloggen kan ik je projecten nog niet ophalen." }
}
Ok "Ingelogd"

Step "Supabase-project kiezen"
$refFile = Join-Path $Root 'supabase\.temp\project-ref'
if (-not $ProjectRef -and (Test-Path $refFile)) { $ProjectRef = (Get-Content $refFile -Raw).Trim() }
$projects = @($list.Projects)
if (-not $ProjectRef) {
  if ($projects.Count -eq 1) {
    $ProjectRef = $projects[0].Ref
  } elseif ($projects.Count -gt 1) {
    Write-Host ""
    for ($i = 0; $i -lt $projects.Count; $i++) { Write-Host "    [$($i + 1)] $($projects[$i].Name)  ($($projects[$i].Ref))" }
    $choice = 0
    while ($choice -lt 1 -or $choice -gt $projects.Count) {
      [int]::TryParse((Read-Host "    Welk project wil je gebruiken? (nummer)"), [ref]$choice) | Out-Null
    }
    $ProjectRef = $projects[$choice - 1].Ref
  } else {
    Warn "Je hebt nog geen Supabase-project. Ik open de pagina om er gratis een te maken."
    Warn "Kies een naam en een databasewachtwoord, en BEWAAR dat wachtwoord."
    Start-Process 'https://supabase.com/dashboard/new'
    Read-Host "    Druk op Enter als het project klaar is (dat duurt ongeveer 2 minuten)"
    $projects = @((Get-Projects).Projects)
    if ($projects.Count -eq 0) { Fail "Ik zie nog steeds geen project. Start het script opnieuw als het klaar is." }
    $ProjectRef = $projects[0].Ref
  }
}
if ($ProjectRef -notmatch '^[a-z]{20}$') { Fail "'$ProjectRef' is geen geldige project-ref (20 kleine letters)." }
Ok "Project: $ProjectRef"
$ApiUrl = "https://$ProjectRef.supabase.co"

# ---------------------------------------------------------------------------
# Databasewachtwoord
# ---------------------------------------------------------------------------
function Ask-DbPassword([string]$reason) {
  if ($reason) { Warn $reason }
  Write-Host "    Het databasewachtwoord heb je gekozen bij het maken van het project." -ForegroundColor Gray
  Write-Host "    Kwijt? Reset het via: Project Settings > Database > Reset database password" -ForegroundColor Gray
  $secure = Read-Host "    Databasewachtwoord" -AsSecureString
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try { $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
  if (-not $plain) { Fail "Geen wachtwoord ingevuld." }
  $env:SUPABASE_DB_PASSWORD = $plain
}

Step "Project koppelen"
if (-not $env:SUPABASE_DB_PASSWORD) { Ask-DbPassword }
$linked = $false
for ($try = 1; $try -le 3 -and -not $linked; $try++) {
  $r = Supa link --project-ref $ProjectRef
  if ($r.Code -eq 0) { $linked = $true; break }
  if ($r.Out -match 'password authentication failed|SASL|invalid password') {
    Start-Process "https://supabase.com/dashboard/project/$ProjectRef/settings/database"
    Ask-DbPassword "Het databasewachtwoord klopt niet."
  } elseif ($r.Out -match 'paused|inactive|restor') {
    Start-Process "https://supabase.com/dashboard/project/$ProjectRef"
    Warn "Je project is gepauzeerd. Klik in het geopende dashboard op 'Restore project'."
    Read-Host "    Druk op Enter als het project weer actief is"
  } else {
    Warn "Koppelen mislukt; ik probeer het opnieuw zonder pooler."
    $r = Supa link --project-ref $ProjectRef --skip-pooler
    if ($r.Code -eq 0) { $linked = $true }
  }
}
if (-not $linked) { Fail "Koppelen aan project $ProjectRef is niet gelukt." }
Ok "Gekoppeld"

# ---------------------------------------------------------------------------
# API-sleutel (publiek, voor de app)
# ---------------------------------------------------------------------------
Step "Publieke API-sleutel ophalen"
$keys = SupaQuiet projects api-keys --output-format json
$AnonKey = $null
$keyItems = From-Json $keys.Out
if ($keyItems) {
  $anon = $keyItems | Where-Object { $_.name -eq 'anon' -and $_.api_key } | Select-Object -First 1
  if (-not $anon) { $anon = $keyItems | Where-Object { "$($_.api_key)" -like 'sb_publishable_*' } | Select-Object -First 1 }
  if ($anon) { $AnonKey = "$($anon.api_key)" }
}
if (-not $AnonKey) { $keys = SupaQuiet projects api-keys }
if (-not $AnonKey) { foreach ($line in ($keys.Out -split "`n")) {
  if ($line -match 'anon' -and $line -match '(eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)') { $AnonKey = $Matches[1]; break }
} }
if (-not $AnonKey -and $keys.Out -match '(sb_publishable_[A-Za-z0-9_-]+)') { $AnonKey = $Matches[1] }
if (-not $AnonKey) {
  Start-Process "https://supabase.com/dashboard/project/$ProjectRef/settings/api-keys"
  Warn "Ik kon de sleutel niet automatisch vinden. Kopieer de 'anon' of 'publishable' key uit het geopende dashboard."
  $AnonKey = (Read-Host "    Plak de sleutel hier").Trim()
}
if (-not $AnonKey) { Fail "Geen API-sleutel." }
Ok "Sleutel gevonden ($($AnonKey.Substring(0, [Math]::Min(12, $AnonKey.Length)))...)"

# ---------------------------------------------------------------------------
# 4. Database
# ---------------------------------------------------------------------------
# Controleert via de REST-API of de tabellen echt bestaan.
# Geeft 'ok', 'missing' of 'unknown' (bv. netwerkfout) terug.
function Test-Schema {
  $headers = @{ apikey = $AnonKey }
  if ($AnonKey -like 'eyJ*') { $headers.Authorization = "Bearer $AnonKey" }
  $result = 'ok'
  # De kolommen fit_vector, score en last_worn en de tabellen wears en taste controleren of ook de nieuwste migratie is toegepast.
  foreach ($query in @('clothing_items?select=id,owned,fit_vector,cutout_path,photos,last_worn', 'outfits?select=id,score', 'tryon_results?select=id', 'wears?select=item_id', 'taste?select=verdict')) {
    $table = $query.Split('?')[0]
    try {
      Invoke-WebRequest -Uri "$ApiUrl/rest/v1/$query&limit=1" -Headers $headers -UseBasicParsing | Out-Null
    } catch {
      $status = 0
      if ($_.Exception.Response) { $status = [int]$_.Exception.Response.StatusCode }
      # 404 = tabel ontbreekt, 400 = kolom ontbreekt (migratie nog niet toegepast)
      if ($status -eq 404 -or $status -eq 400) { return 'missing' }
      Warn "Controle van tabel '$table' lukte niet (HTTP ${status}: $($_.Exception.Message))."
      $result = 'unknown'
    }
  }
  return $result
}

Step "Database en opslag aanmaken"
$schema = Test-Schema
if ($schema -eq 'ok') {
  Ok "De tabellen bestaan al en zijn up-to-date"
} else {
  $done = $false
  $lastPush = $null
  for ($try = 1; $try -le 4 -and -not $done; $try++) {
    $r = Supa db push --remote --yes
    $lastPush = $r
    if ($r.Out -match 'password authentication failed|SASL') {
      Ask-DbPassword "Het databasewachtwoord klopt niet."
      continue
    }
    $schema = Test-Schema
    if ($schema -eq 'ok') { $done = $true; break }
    if ($schema -eq 'unknown' -and $r.Code -eq 0) {
      Warn "De push is gelukt, maar ik kan de tabellen niet via internet controleren. Ik ga ervan uit dat het goed is."
      $done = $true; break
    }

    if ($r.Out -match 'up to date|No migrations') {
      Warn "Supabase denkt dat de migratie al gedaan is, maar de tabellen ontbreken. Ik herstel de migratiegeschiedenis."
      Supa migration repair $Migration --status reverted --remote --yes | Out-Null
    } elseif ($r.Out -match 'connect|timeout|dial|refused|no route') {
      Warn "Verbindingsprobleem; ik koppel opnieuw zonder pooler en probeer het nog eens."
      Supa link --project-ref $ProjectRef --skip-pooler | Out-Null
    } elseif ($r.Out -match 'paused|inactive') {
      Start-Process "https://supabase.com/dashboard/project/$ProjectRef"
      Read-Host "    Je project is gepauzeerd. Herstel het in het dashboard en druk op Enter"
    } else {
      Warn "Onverwachte uitvoer; ik toon de migratiestatus en probeer het opnieuw."
      Supa migration list --remote | Out-Null
      Start-Sleep -Seconds 3
    }
  }
  if (-not $done) {
    Fail "De database kon niet worden aangemaakt. Stuur setup-log.txt mee, dan kijk ik wat er misgaat."
  }
  Ok "Tabellen, beveiliging en opslag-buckets aangemaakt"
}

Step "Inloginstellingen bijwerken (geen bevestigingsmail nodig)"
$r = Supa config push --yes
if ($r.Code -eq 0) {
  Ok "Bijgewerkt"
} else {
  Warn "Kon de instellingen niet automatisch bijwerken."
  Warn "Zet zelf 'Confirm email' uit: Authentication > Sign In / Providers > Email."
  Start-Process "https://supabase.com/dashboard/project/$ProjectRef/auth/providers"
}

# ---------------------------------------------------------------------------
# 5. Serverfuncties
# ---------------------------------------------------------------------------
function Get-MissingFunctions {
  $l = Supa functions list
  return @($Functions | Where-Object { $l.Out -notmatch [regex]::Escape($_) })
}

Step "Serverfuncties uploaden"
$deployArgs = @('functions', 'deploy') + $Functions + @('--use-api', '--yes')
Supa @deployArgs | Out-Null
$missing = Get-MissingFunctions
if ($missing.Count -gt 0) {
  Warn "Nog niet online: $($missing -join ', '). Ik probeer ze een voor een, met extra uitvoer."
  foreach ($fn in $missing) {
    Supa functions deploy $fn --use-api --yes --debug | Out-Null
  }
  $missing = Get-MissingFunctions
}
if ($missing.Count -gt 0) { Fail "Deze functies staan nog niet online: $($missing -join ', '). Stuur setup-log.txt mee." }
Ok "Alle serverfuncties staan online ($($Functions -join ', '))"

# ---------------------------------------------------------------------------
# Optioneel: gratis AI- en winkelsleutels
# ---------------------------------------------------------------------------
Step "Gratis AI en winkelzoeken (optioneel)"
$secretList = Supa secrets list
$skipFile = Join-Path $Root 'supabase\.temp\closeth-overgeslagen-sleutels'
$skipped = @()
if (Test-Path $skipFile) { $skipped = @(Get-Content $skipFile) }

function Test-GeminiKey([string]$key) {
  try {
    Invoke-WebRequest -Uri 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1' -Headers @{ 'x-goog-api-key' = $key } -UseBasicParsing | Out-Null
    return $true
  } catch { return $false }
}

function Test-HfToken([string]$key) {
  try {
    Invoke-WebRequest -Uri 'https://huggingface.co/api/whoami-v2' -Headers @{ Authorization = "Bearer $key" } -UseBasicParsing | Out-Null
    return $true
  } catch { return $false }
}

$optionalKeys = @(
  @{ Name = 'HF_TOKEN'; Title = 'Hugging Face (gratis, voor virtueel passen)'; Url = 'https://huggingface.co/settings/tokens/new?tokenType=read';
     Why = 'Aanrader: zonder deze sleutel is het gratis tegoed om kleding te passen na een of twee keer op. Kies het type Read, geef hem een naam en druk op Create token.' },
  @{ Name = 'GEMINI_API_KEY'; Title = 'Google Gemini (gratis)'; Url = 'https://aistudio.google.com/apikey';
     Why = 'Stelt slimmere outfits samen en bedenkt betere winkelsuggesties. Kleding herkennen werkt ook zonder. Gratis met een dagquotum; Google kan gratis-tier-gegevens gebruiken om producten te verbeteren.' },
  @{ Name = 'OPENROUTER_API_KEY'; Title = 'OpenRouter (gratis reserve)'; Url = 'https://openrouter.ai/settings/keys';
     Why = 'Reserve als je Gemini-quotum op is: gratis modellen die outfits kunnen samenstellen.' },
  @{ Name = 'SERPAPI_KEY'; Title = 'SerpApi Google Shopping (gratis, 250 zoekopdrachten/maand)'; Url = 'https://serpapi.com/manage-api-key';
     Why = 'Vindt echte producten online (foto, prijs, winkel) die je kast aanvullen, zodat je ze ook virtueel kunt passen.' }
)

$newSkips = @($skipped)
foreach ($k in $optionalKeys) {
  if ($secretList.Out -match [regex]::Escape($k.Name)) { Ok "$($k.Title): staat al ingesteld"; continue }
  if ($skipped -contains $k.Name) { Info "$($k.Title): eerder overgeslagen (verwijder $skipFile om opnieuw te kiezen)"; continue }
  Write-Host ""
  Write-Host "    $($k.Title)" -ForegroundColor White
  Write-Host "    $($k.Why)" -ForegroundColor Gray
  $answer = Read-Host "    Instellen? Ik open de pagina waar je gratis een sleutel maakt. [j/N]"
  if ($answer -notmatch '^(j|ja|y|yes)$') { $newSkips += $k.Name; continue }
  Start-Process $k.Url
  for ($attempt = 1; $attempt -le 2; $attempt++) {
    $secure = Read-Host "    Plak de sleutel (wordt niet getoond)" -AsSecureString
    $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try { $value = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr).Trim() }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
    if (-not $value) { Warn "Leeg, overgeslagen."; break }
    if ($k.Name -eq 'GEMINI_API_KEY' -and -not (Test-GeminiKey $value)) {
      Warn "Deze Gemini-sleutel werkt niet (controleer of je hem helemaal hebt gekopieerd)."
      continue
    }
    if ($k.Name -eq 'HF_TOKEN' -and -not (Test-HfToken $value)) {
      Warn "Deze Hugging Face-sleutel werkt niet (hij begint met hf_; controleer of je hem helemaal hebt gekopieerd)."
      continue
    }
    $r = SupaQuiet secrets set "$($k.Name)=$value"
    $value = $null
    if ($r.Code -eq 0) { Ok "$($k.Title) ingesteld" } else { Warn "Opslaan mislukt; je kunt het later opnieuw proberen door dit script te draaien." }
    break
  }
}
if ($newSkips.Count -gt $skipped.Count) {
  New-Item -ItemType Directory -Force -Path (Split-Path $skipFile) | Out-Null
  $newSkips | Select-Object -Unique | Set-Content -Path $skipFile -Encoding ASCII
}

# ---------------------------------------------------------------------------
# 6. App-configuratie
# ---------------------------------------------------------------------------
Step "App configureren"
$envFile = Join-Path $Root 'mobile\.env'
@(
  "EXPO_PUBLIC_SUPABASE_URL=$ApiUrl",
  "EXPO_PUBLIC_SUPABASE_ANON_KEY=$AnonKey"
) | Set-Content -Path $envFile -Encoding ASCII
Ok "mobile\.env geschreven"

# ---------------------------------------------------------------------------
# 7. Installeren en starten
# ---------------------------------------------------------------------------
Step "App-onderdelen installeren (de eerste keer duurt dit een paar minuten)"
Set-Location (Join-Path $Root 'mobile')
& npm install --no-fund --no-audit
if ($LASTEXITCODE -ne 0) {
  Warn "Installatie mislukt; ik ruim op en probeer het opnieuw."
  Remove-Item node_modules -Recurse -Force -ErrorAction SilentlyContinue
  & npm cache verify | Out-Null
  & npm install --no-fund --no-audit --legacy-peer-deps
  if ($LASTEXITCODE -ne 0) { Fail "npm install blijft mislukken. Stuur setup-log.txt mee." }
}
Ok "Geinstalleerd"

Write-Host ""
Write-Host "=============================================" -ForegroundColor Green
Write-Host "  Klaar! Supabase-project: $ProjectRef" -ForegroundColor Green
Write-Host "=============================================" -ForegroundColor Green

if ($NoStart) {
  Write-Host "Start de app later met:  cd mobile ; npx expo start"
  try { Stop-Transcript | Out-Null } catch {}
  exit 0
}

Write-Host ""
Write-Host "De app start nu. Zo open je hem op je telefoon:" -ForegroundColor Cyan
Write-Host "  1. Installeer 'Expo Go' uit de App Store of Play Store"
Write-Host "  2. Zorg dat je telefoon op hetzelfde wifi-netwerk zit als deze computer"
Write-Host "  3. Scan de QR-code hieronder (iPhone: met de camera, Android: in Expo Go)"
Write-Host "  4. Maak in de app een account aan met je e-mailadres"
Write-Host ""
Write-Host "Werkt de QR-code niet? Sluit af (Ctrl+C) en start opnieuw met:  setup.cmd -Tunnel" -ForegroundColor Gray
Write-Host ""
try { Stop-Transcript | Out-Null } catch {}

if ($Tunnel) { & npx expo start --tunnel } else { & npx expo start }
