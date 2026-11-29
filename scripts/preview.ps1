<#
preview.ps1 — serve the built UI on its own port with a simulated engine and a throwaway data folder.
Nothing installed is touched, and no model or GPU is used.

  .\scripts\preview.ps1 -HostDir C:\src\Strata\app\host
  .\scripts\preview.ps1 -HostDir <a built tree> -Port 9100

Then open http://localhost:<Port>. Ctrl+C stops it.

STRATA_DEMO_REASONING=1 makes the simulated engine emit a short chain of thought, so the thinking
band has something to show while you look at the layout. A real model streams reasoning anyway; that
flag never reaches a packaged build.
#>
param(
  [string]$HostDir = '',               # the host folder of a Strata checkout you built in (app\host)
  [string]$Dist = '',                  # defaults to <HostDir>\dist
  [int]$Port = 9100,
  [string]$Home = ''                   # data folder; defaults to a temp one
)
$ErrorActionPreference = 'Stop'

if (-not $HostDir) { Write-Host 'Pass -HostDir <path to app\host of a built Strata checkout>.' -ForegroundColor Yellow; exit 1 }
if (-not (Test-Path (Join-Path $HostDir 'server\index.mjs'))) { Write-Host "No host server at $HostDir\server\index.mjs." -ForegroundColor Yellow; exit 1 }

if (-not $Dist) { $Dist = Join-Path $HostDir 'dist' }
if (-not (Test-Path (Join-Path $Dist 'index.html'))) { Write-Host "No built UI at $Dist. Build it first (npm run build)." -ForegroundColor Yellow; exit 1 }

if (-not $Home) { $Home = Join-Path $env:TEMP 'refracted-strata-preview' }
New-Item -ItemType Directory -Force -Path $Home | Out-Null

$env:STRATA_HOME = $Home
$env:STRATA_DIST = $Dist
$env:STRATA_PORT = "$Port"
$env:STRATA_REAL_ENGINE = '0'          # simulated runtime: no engine, no model, no GPU
if (-not $env:STRATA_DEMO_REASONING) { $env:STRATA_DEMO_REASONING = '1' }

Write-Host "host code:  $HostDir" -ForegroundColor Cyan
Write-Host "UI build:   $Dist" -ForegroundColor Cyan
Write-Host "data:       $Home  (throwaway)" -ForegroundColor Green
Write-Host "open:       http://localhost:$Port" -ForegroundColor Green

Push-Location $HostDir
try { node server\index.mjs --dist $Dist } finally { Pop-Location }
