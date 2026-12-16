<#
build-and-swap.ps1 — put the refracted UI into an installed Strata app, or take it back out.

  .\scripts\build-and-swap.ps1 -Repo C:\src\Strata -Tag v0.2.33 -Install "C:\Program Files\Strata"
        Build our build against that tag and mirror it into <Install>\host\dist.

  .\scripts\build-and-swap.ps1 -Install "C:\Program Files\Strata" -Source C:\src\refracted-strata-ui\dist-0.2.33
        Skip the build; mirror an already built folder (its BUILD-INFO.txt must name the tag).

  .\scripts\build-and-swap.ps1 -Install "C:\Program Files\Strata" -Restore
        Put the shipped UI back and remove ours.

You do NOT need to quit Strata first: the swap is file-level, and the mirror completes even while the app
runs (the webview can hold a file mid-copy at worst, and the hash re-check afterwards catches any skip). The
swapped UI shows at Strata's next restart, whenever that comes. After any swap the script re-reads index.html
and compares hashes.

Nothing outside <Install>\host\dist, <Install>\host\dist-orig and <Install>\host\server\index.mjs is
touched: models, chats, settings and tuning stay as they are. The folder rail needs six lines in the host's
server code, so the build flow also copies the tree's server\index.mjs over the install's, keeping the
shipped file once at host\server\index-orig.mjs; -Restore puts it back. Never copy server\inference.mjs:
its demo-reasoning change is dev-only and lives in the build tree.
#>
param(
  [string]$Repo,                       # a Strata git checkout (clone https://github.com/Niko1221/Strata)
  [string]$Tag = 'v0.2.33',            # the tag matching the installed app version
  [string]$Install = '',               # the installed app folder (contains host\dist)
  [string]$Source = '',                # an already built dist to mirror instead of building
  [switch]$Restore,
  [string]$Worktree = ''               # where to put the build tree; defaults beside this repo
)
$ErrorActionPreference = 'Stop'

$thisRoot = Split-Path $PSScriptRoot -Parent
$distDir   = if ($Install) { Join-Path $Install 'host\dist' } else { '' }
$backupDir = if ($Install) { Join-Path $Install 'host\dist-orig' } else { ''}
$ServerFile = ''                       # the build tree's patched server\index.mjs, when there is one

function ReadInstalledVersion([string]$install) {
  $pkg = Join-Path $install 'host\package.json'
  if (-not (Test-Path $pkg)) { return 'unknown' }
  try { return (Get-Content $pkg -Raw | ConvertFrom-Json).version } catch { return 'unknown' }
}

if ($Restore) {
  if (-not (Test-Path $backupDir)) { Write-Host "Nothing to restore: $backupDir does not exist." -ForegroundColor Yellow; exit 1 }
  if (Test-Path $distDir) { Remove-Item $distDir -Recurse -Force }
  Move-Item $backupDir $distDir
  $srvOrig = Join-Path $Install 'host\server\index-orig.mjs'
  if (Test-Path $srvOrig) {
    Copy-Item $srvOrig (Join-Path $Install 'host\server\index.mjs') -Force
    Write-Host 'The shipped server file is back too.' -ForegroundColor Green
  }
  Write-Host "Shipped UI is back at $distDir. Start Strata again." -ForegroundColor Green
  exit 0
}

if (-not $Install) { Write-Host 'Pass -Install <folder of the installed app>.' -ForegroundColor Yellow; exit 1 }
if (-not (Test-Path (Join-Path $Install 'host'))) { Write-Host "No host folder at $Install\host." -ForegroundColor Yellow; exit 1 }

$appVersion = ReadInstalledVersion $Install
$builtVersion = 'unknown'

if ($Source) {
  if (-not (Test-Path (Join-Path $Source 'index.html'))) { Write-Host "No built UI at $Source." -ForegroundColor Yellow; exit 1 }
  $info = Join-Path $Source 'BUILD-INFO.txt'
  if (Test-Path $info) {
    $m = [regex]::Match((Get-Content $info -First 1), 'v?(\d+\.\d+\.\d+)')
    if ($m.Success) { $builtVersion = $m.Groups[1].Value }
  }
} else {
  # ---- build our parts onto a clean tree of the tag ----
  if (-not $Repo) { Write-Host 'Pass -Repo <a Strata checkout> (or -Source <a built dist>).' -ForegroundColor Yellow; exit 1 }

  git -C $Repo fetch --tags
  if (-not $Worktree) { $Worktree = Join-Path $thisRoot 'worktrees' }
  New-Item -ItemType Directory -Force -Path $Worktree | Out-Null
  $buildTree = Join-Path $Worktree ("wt-" + $Tag.TrimStart('v'))
  if (Test-Path $buildTree) { Remove-Item $buildTree -Recurse -Force }
  git -C $Repo worktree add $buildTree $Tag

  # app/host from v0.2.16 on, apps/host before that.
  $hostDir = if (Test-Path (Join-Path $buildTree 'app\host')) { Join-Path $buildTree 'app\host' } else { Join-Path $buildTree 'apps\host' }
  if (-not (Test-Path $hostDir)) { Write-Host "No host folder in this tag (looked for app\host and apps\host)." -ForegroundColor Yellow; exit 1 }
  $srcRoot = Join-Path $hostDir 'src'

  # 1. put our work on the tree. When the delta patch for this tag exists it carries the added
  #    files AND the edits to upstream files, so it is the whole job - do not copy files/ over it
  #    (git apply --3way refuses new-file hunks onto files that already sit there untracked).
  $delta = Join-Path $thisRoot ("patches\delta-" + $Tag + ".patch")
  if (Test-Path $delta) {
    Push-Location $buildTree
    try { git apply --3way $delta } finally { Pop-Location }
    $unmerged = git -C $buildTree diff --name-only --diff-filter=U
    if ($unmerged) {
      Write-Host "Conflicts (resolve by hand, then re-run with -Source <the built dist>):" -ForegroundColor Yellow
      $unmerged | ForEach-Object { Write-Host "  $_" -ForegroundColor Yellow }
      Write-Host 'Our insertion points are listed in docs/reapply.md. Keep upstream lines, put our components before them.' -ForegroundColor DarkGray
      exit 2
    }
  } else {
    # 2. no delta for this tag: drop in the files we add, then the upstream edits go by hand
    foreach ($rel in Get-ChildItem (Join-Path $thisRoot 'files') -Recurse -File) {
      $target = $rel.FullName.Substring((Join-Path $thisRoot 'files').Length + 1)
      $target = $target -replace '^app\\host\\src\\', ''
      $dst = Join-Path $srcRoot $target
      New-Item -ItemType Directory -Force -Path (Split-Path $dst -Parent) | Out-Null
      Copy-Item $rel.FullName $dst -Force
    }
    Write-Host "No delta patch for $Tag. The added files are copied; apply the edits from docs/reapply.md by hand." -ForegroundColor Yellow
  }

  # 3. build
  Push-Location $hostDir
  try {
    npm ci
    npm run typecheck
    npm run build
  } finally { Pop-Location }

  $Source = Join-Path $hostDir 'dist'
  $ServerFile = Join-Path $hostDir 'server\index.mjs'
  $builtVersion = $Tag.TrimStart('v')
  Set-Content -Path (Join-Path $Source 'BUILD-INFO.txt') -Value ("Built from $Tag, $(Get-Date -Format 'yyyy-MM-dd HH:mm'), by refracted-strata-ui build-and-swap.ps1.") -Encoding ASCII
}

Write-Host "installed app version:  $appVersion" -ForegroundColor Cyan
Write-Host "this build is from:     $builtVersion" -ForegroundColor Cyan
if ($builtVersion -ne 'unknown' -and $appVersion -ne 'unknown' -and $appVersion -ne $builtVersion) {
  Write-Host "MISMATCH: the install is $appVersion and this build is $builtVersion. Build against the installed tag first." -ForegroundColor Red
  exit 1
}

if (Get-Process -Name 'strata-desktop' -ErrorAction SilentlyContinue) {
  Write-Host 'Strata is running - quit it, or some files may be held while they are replaced.' -ForegroundColor Yellow
}

# keep the shipped UI once, then mirror ours in. /MIR also clears leftovers from an earlier swap.
if (-not (Test-Path $backupDir)) {
  Move-Item $distDir $backupDir
  Write-Host "shipped UI kept at $backupDir" -ForegroundColor Green
}

robocopy $Source $distDir /MIR /NFL /NDL /NJH /NJS | Out-Null
if ($LASTEXITCODE -gt 7) { Write-Host "copy failed (robocopy exit $LASTEXITCODE)" -ForegroundColor Red; exit 1 }

# read the result back rather than trusting the copy
$served = [regex]::Matches((Get-Content (Join-Path $distDir 'index.html') -Raw), 'assets/(index-[A-Za-z0-9_-]+\.(?:js|css))') |
  ForEach-Object { $_.Groups[1].Value }
Write-Host "served entry now: $($served -join ', ')" -ForegroundColor Cyan
$mismatch = 0
foreach ($f in Get-ChildItem $Source -Recurse -File) {
  $rel = $f.FullName.Substring($Source.Length + 1)
  $dst = Join-Path $distDir $rel
  if (-not (Test-Path $dst)) { $mismatch++; continue }
  if ((Get-FileHash $f.FullName -Algorithm SHA256).Hash -ne (Get-FileHash $dst -Algorithm SHA256).Hash) { $mismatch++ }
}
Write-Host "files differing from the source build: $mismatch" -ForegroundColor $(if ($mismatch) { 'Red' } else { 'Green' })

# the folder rail's six server lines: the build flow carries them, -Source does not
if ($ServerFile -and (Test-Path $ServerFile)) {
  $srvDir = Join-Path $Install 'host\server'
  $srvOrig = Join-Path $srvDir 'index-orig.mjs'
  if (-not (Test-Path $srvOrig)) {
    Copy-Item (Join-Path $srvDir 'index.mjs') $srvOrig -Force
    Write-Host "shipped server file kept at $srvOrig" -ForegroundColor Green
  }
  Copy-Item $ServerFile (Join-Path $srvDir 'index.mjs') -Force
  Write-Host 'folder rail server line copied into the install' -ForegroundColor Green
} else {
  Write-Host "Note: -Source mirrors the dist only. Copy the built tree's server\index.mjs over the install's if you want the folder rail on the chat's own folder." -ForegroundColor DarkGray
}

Write-Host 'Start Strata again to see it.' -ForegroundColor Green
