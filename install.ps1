# Installation complete de Phyrexian Duplicator Web App sur un PC Windows vierge.
# Etapes : winget -> uv -> Node.js -> pnpm -> dependances Python -> dependances JS.
# Peut etre relance sans risque : les elements deja presents sont ignores.

$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

# Journal complet de l'installation : logs\install.log
New-Item -ItemType Directory -Force -Path (Join-Path $PSScriptRoot 'logs') | Out-Null
Start-Transcript -Path (Join-Path $PSScriptRoot 'logs\install.log') -Force | Out-Null

$PnpmVersion = '11.25.0'
$NodeMinMajor = 24

function Write-Step($n, $total, $text) {
    Write-Host ''
    Write-Host "[$n/$total] $text" -ForegroundColor Cyan
}
function Write-Ok($text)   { Write-Host "  OK  $text" -ForegroundColor Green }
function Write-Warn2($text){ Write-Host "  !!  $text" -ForegroundColor Yellow }

function Update-SessionPath {
    # Preserve portable tools and prepend newly installed user/machine paths.
    $machine = [Environment]::GetEnvironmentVariable('Path', 'Machine')
    $user = [Environment]::GetEnvironmentVariable('Path', 'User')
    $npmBin = Join-Path $env:APPDATA 'npm'
    $wingetLinks = Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Links'
    $env:Path = "$env:Path;$machine;$user;$npmBin;$wingetLinks"
}

function Test-Command($name) {
    return [bool](Get-Command $name -ErrorAction SilentlyContinue)
}

function Install-WithWinget($id, $label) {
    Write-Host "  Installation de $label via winget (peut demander une autorisation administrateur)..."
    if (-not (Test-Command 'winget')) {
        throw "winget est introuvable. Installe App Installer depuis le Microsoft Store puis relance install.bat."
    }
    winget install --id $id --exact --silent --accept-package-agreements --accept-source-agreements
    # Code 0 = installe ; -1978335189 = deja installe / aucune mise a jour disponible
    if ($LASTEXITCODE -ne 0 -and $LASTEXITCODE -ne -1978335189) {
        throw "Echec de l'installation de $label (code $LASTEXITCODE)."
    }
    Update-SessionPath
}

function Get-NodeMajor {
    if (-not (Test-Command 'node')) { return 0 }
    $v = (node -v).Trim().TrimStart('v')
    return [int]($v.Split('.')[0])
}

$total = 6

try {
    Write-Host '=== Installation de Phyrexian Duplicator Web App ===' -ForegroundColor White
    Write-Host "Dossier : $PSScriptRoot"
    Update-SessionPath

    # 1. winget
    Write-Step 1 $total 'Verification de winget'
    if (Test-Command 'winget') { Write-Ok 'winget disponible' }
    else { Write-Warn2 'winget absent : requis uniquement pour installer uv ou Node.js.' }

    # 2. uv (gere aussi Python automatiquement)
    Write-Step 2 $total 'uv (gestionnaire Python, installe aussi Python 3.13 si besoin)'
    if (Test-Command 'uv') {
        Write-Ok ("uv deja installe : " + (uv --version))
    } else {
        Install-WithWinget 'astral-sh.uv' 'uv'
        if (-not (Test-Command 'uv')) { throw "uv installe mais introuvable. Ferme cette fenetre et relance install.bat." }
        Write-Ok ("uv installe : " + (uv --version))
    }

    # 3. Node.js
    Write-Step 3 $total "Node.js (version $NodeMinMajor ou plus recente)"
    $major = Get-NodeMajor
    if ($major -ge $NodeMinMajor) {
        Write-Ok ("Node.js deja installe : " + (node -v))
    } else {
        if ($major -gt 0) { Write-Warn2 "Node.js v$major detecte, version $NodeMinMajor minimum requise." }
        Install-WithWinget 'OpenJS.NodeJS.LTS' 'Node.js LTS'
        $major = Get-NodeMajor
        if ($major -lt $NodeMinMajor) {
            throw "Node.js $NodeMinMajor+ introuvable apres installation. Ferme cette fenetre et relance install.bat."
        }
        Write-Ok ("Node.js installe : " + (node -v))
    }

    # 4. pnpm
    Write-Step 4 $total "pnpm $PnpmVersion"
    $currentPnpm = $null
    if (Test-Command 'pnpm') { $currentPnpm = (pnpm -v).Trim() }
    if ($currentPnpm -eq $PnpmVersion) {
        Write-Ok "pnpm $PnpmVersion deja installe"
    } else {
        Write-Host "  Installation globale de pnpm $PnpmVersion via npm."
        npm install -g "pnpm@$PnpmVersion"
        if ($LASTEXITCODE -ne 0) { throw 'Echec de npm install -g pnpm.' }
        Update-SessionPath
        if (-not (Test-Command 'pnpm')) { throw "pnpm installe mais introuvable. Ferme cette fenetre et relance install.bat." }
        $installedPnpm = (pnpm -v).Trim()
        if ($installedPnpm -ne $PnpmVersion) {
            throw "La version active de pnpm est $installedPnpm au lieu de $PnpmVersion. Ferme cette fenetre et relance install.bat."
        }
        Write-Ok ("pnpm installe : " + $installedPnpm)
    }

    # 5. Dependances Python
    Write-Step 5 $total 'Dependances Python (uv sync --locked)'
    uv sync --locked
    if ($LASTEXITCODE -ne 0) { throw 'Echec de uv sync.' }
    Write-Ok 'Environnement Python pret (.venv)'

    # 6. Dependances JavaScript
    Write-Step 6 $total 'Dependances JavaScript (pnpm install --frozen-lockfile)'
    pnpm --dir frontend install --frozen-lockfile
    if ($LASTEXITCODE -ne 0) { throw 'Echec de pnpm install.' }
    Write-Ok 'Dependances JavaScript pretes (frontend/node_modules)'

    Write-Host ''
    Write-Host '=== Installation terminee. Lance maintenant start.bat ===' -ForegroundColor Green
    Stop-Transcript | Out-Null
    exit 0
}
catch {
    Write-Host ''
    Write-Host "ERREUR : $($_.Exception.Message)" -ForegroundColor Red
    try { Stop-Transcript | Out-Null } catch { }
    exit 1
}
