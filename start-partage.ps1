# Lance Phyrexian Duplicator en MODE PARTAGE.
# L'interface (port 5173) devient accessible depuis d'autres appareils : meme reseau local ou Tailscale.
# Le backend reste local (127.0.0.1:8000) : il n'est joignable qu'a travers le proxy de l'interface.
#
# ATTENTION : l'application n'a AUCUNE authentification. Toute personne qui peut joindre ce PC
# sur le port 5173 peut utiliser l'application, voir, modifier et supprimer les decks enregistres,
# et envoyer des fichiers sur ce disque. A utiliser uniquement sur un reseau de confiance.
# Ne JAMAIS rediriger un port de la box vers ce PC.
#
# Prerequis : avoir execute install.bat une fois. Pour un usage local simple, utiliser start.bat.

$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$root = $PSScriptRoot

# Journal : logs\start-partage.log (les journaux des serveurs sont ecrits comme avec start.bat)
$logDir = Join-Path $root 'logs'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
Start-Transcript -Path (Join-Path $logDir 'start-partage.log') -Force | Out-Null

$BackendHost  = '127.0.0.1'
$BackendPort  = 8000
$FrontendPort = 5173
$AppUrl       = "http://localhost:$FrontendPort"

function Update-SessionPath {
    $machine = [Environment]::GetEnvironmentVariable('Path', 'Machine')
    $user = [Environment]::GetEnvironmentVariable('Path', 'User')
    $npmBin = Join-Path $env:APPDATA 'npm'
    $wingetLinks = Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Links'
    $env:Path = "$env:Path;$machine;$user;$npmBin;$wingetLinks"
}

function Test-Command($name) {
    return [bool](Get-Command $name -ErrorAction SilentlyContinue)
}

function Test-PortBusy($port) {
    $c = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
    return [bool]$c
}

function Wait-ForUrl($url, $timeoutSec, $process) {
    $deadline = (Get-Date).AddSeconds($timeoutSec)
    while ((Get-Date) -lt $deadline) {
        $process.Refresh()
        if ($process.HasExited) { return $false }
        try {
            $r = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2
            if ($r.StatusCode -ge 200 -and $r.StatusCode -lt 500) { return $true }
        } catch { }
        Start-Sleep -Milliseconds 700
    }
    return $false
}

# Adresses IPv4 de ce PC (hors boucle locale et adresses automatiques 169.254.x.x).
# Les adresses 100.64.0.0 a 100.127.255.255 sont celles de Tailscale.
function Get-ShareAddresses {
    $result = @()
    $all = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
        Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' -and $_.AddressState -eq 'Preferred' }
    foreach ($a in $all) {
        $kind = 'Reseau local'
        if ($a.IPAddress -match '^100\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\.') { $kind = 'Tailscale' }
        $result += [pscustomobject]@{ Kind = $kind; Ip = $a.IPAddress; Adapter = $a.InterfaceAlias }
    }
    return $result
}

$backendProcess = $null
$frontendProcess = $null

try {
    Update-SessionPath

    Write-Host ''
    Write-Host '=== MODE PARTAGE ===' -ForegroundColor Yellow
    Write-Host "Toute personne qui peut joindre ce PC sur le port $FrontendPort pourra utiliser l'application,"
    Write-Host 'voir, modifier et SUPPRIMER vos decks enregistres, et envoyer des fichiers sur ce disque.'
    Write-Host "L'application n'a aucun mot de passe. A utiliser uniquement sur un reseau de confiance"
    Write-Host '(votre reseau prive, ou Tailscale). Ne redirigez JAMAIS un port de votre box vers ce PC.'
    Write-Host ''
    $answer = Read-Host 'Tapez la LETTRE O (comme Oui, pas le chiffre zero) puis Entree pour continuer'
    if ($answer -notin @('O', 'o', 'Oui', 'oui')) {
        Write-Host 'Annule. Rien n''a ete lance.'
        Write-Host 'Si vous vouliez continuer : relancez, puis tapez la LETTRE O (pas le chiffre zero 0).'
        Stop-Transcript | Out-Null
        exit 0
    }

    foreach ($cmd in 'uv', 'pnpm', 'node') {
        if (-not (Test-Command $cmd)) {
            throw "'$cmd' est introuvable. Lance d'abord install.bat."
        }
    }
    if (-not (Test-Path (Join-Path $root '.venv')) -or -not (Test-Path (Join-Path $root 'frontend\node_modules'))) {
        throw "Dependances manquantes. Lance d'abord install.bat."
    }

    if (Test-PortBusy $BackendPort) {
        throw "Le port $BackendPort est deja utilise (une instance tourne peut-etre deja). Ferme-la puis relance."
    }
    if (Test-PortBusy $FrontendPort) {
        throw "Le port $FrontendPort est deja utilise (une instance tourne peut-etre deja). Ferme-la puis relance."
    }

    Write-Host 'Demarrage du backend (local uniquement)...' -ForegroundColor Cyan
    $safeRoot = $root.Replace("'", "''")
    $safeLogDir = $logDir.Replace("'", "''")
    $backendCmd = "`$host.UI.RawUI.WindowTitle = 'Phyrexian - Backend'; `$env:NO_COLOR = '1'; Set-Location -LiteralPath '$safeRoot'; Remove-Item -LiteralPath '$safeLogDir\backend.log' -ErrorAction SilentlyContinue; cmd /c 'uv run uvicorn backend.app.main:app --host $BackendHost --port $BackendPort 2>&1' | ForEach-Object { `$_; Add-Content -LiteralPath '$safeLogDir\backend.log' -Value `$_ -Encoding UTF8 }"
    $backendEncoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($backendCmd))
    $backendProcess = Start-Process powershell -ArgumentList '-NoProfile', '-EncodedCommand', $backendEncoded -PassThru

    Write-Host 'Demarrage du frontend (accessible depuis le reseau)...' -ForegroundColor Cyan
    $frontendCmd = "`$host.UI.RawUI.WindowTitle = 'Phyrexian - Frontend (PARTAGE)'; `$env:NO_COLOR = '1'; Set-Location -LiteralPath '$safeRoot'; Remove-Item -LiteralPath '$safeLogDir\frontend.log' -ErrorAction SilentlyContinue; cmd /c 'pnpm --dir frontend dev --host 0.0.0.0 --port $FrontendPort --strictPort 2>&1' | ForEach-Object { `$_; Add-Content -LiteralPath '$safeLogDir\frontend.log' -Value `$_ -Encoding UTF8 }"
    $frontendEncoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($frontendCmd))
    $frontendProcess = Start-Process powershell -ArgumentList '-NoProfile', '-EncodedCommand', $frontendEncoded -PassThru

    Write-Host "Attente du backend (http://${BackendHost}:$BackendPort/api/health)..."
    if (-not (Wait-ForUrl "http://${BackendHost}:$BackendPort/api/health" 90 $backendProcess)) {
        throw "Le backend ne repond pas. Consulte logs\backend.log pour l'erreur."
    }
    Write-Host 'Backend pret.' -ForegroundColor Green

    Write-Host "Attente du frontend ($AppUrl)..."
    if (-not (Wait-ForUrl "http://127.0.0.1:$FrontendPort" 90 $frontendProcess)) {
        throw "Le frontend ne repond pas. Consulte logs\frontend.log pour l'erreur."
    }
    Write-Host 'Frontend pret.' -ForegroundColor Green

    Start-Process $AppUrl

    Write-Host ''
    Write-Host '=== Adresses a donner a vos correspondants ===' -ForegroundColor Yellow
    $addresses = @(Get-ShareAddresses)
    if ($addresses.Count -eq 0) {
        Write-Host "Aucune adresse reseau detectee. Verifiez que ce PC est connecte au reseau (Wi-Fi ou Ethernet)." -ForegroundColor Red
    } else {
        foreach ($a in $addresses) {
            Write-Host ("  http://{0}:{1}    ({2} - {3})" -f $a.Ip, $FrontendPort, $a.Kind, $a.Adapter)
        }
        Write-Host ''
        Write-Host "Choisissez l'adresse de votre Wi-Fi ou de votre Ethernet pour un appareil du meme reseau,"
        Write-Host "ou celle marquee 'Tailscale' pour un correspondant distant connecte a votre compte Tailscale."
        Write-Host "Utilisez toujours l'ADRESSE IP : un nom de domaine serait refuse par le serveur."
    }
    Write-Host ''
    Write-Host "Si un appareil n'arrive pas a se connecter :" -ForegroundColor Cyan
    Write-Host "  - Au premier lancement, Windows affiche une fenetre du Pare-feu pour Node.js : cochez"
    Write-Host "    'Reseaux prives' UNIQUEMENT (jamais 'Reseaux publics')."
    Write-Host "  - Le reseau Wi-Fi/Ethernet de ce PC doit etre en profil 'Prive' (Parametres > Reseau)."
    Write-Host ''
    Write-Host "Pour arreter le partage : fermez les fenetres 'Phyrexian - Backend' et 'Phyrexian - Frontend (PARTAGE)'."
    Stop-Transcript | Out-Null
    exit 0
}
catch {
    foreach ($process in @($backendProcess, $frontendProcess)) {
        if ($null -ne $process -and -not $process.HasExited) {
            try {
                & taskkill.exe /PID $process.Id /T /F 2>&1 | Out-Null
            } catch {
                Stop-Process -Id $process.Id -ErrorAction SilentlyContinue
            }
        }
    }
    Write-Host ''
    Write-Host "ERREUR : $($_.Exception.Message)" -ForegroundColor Red
    try { Stop-Transcript | Out-Null } catch { }
    exit 1
}
