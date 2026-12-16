# Lance le backend (FastAPI) et le frontend (Vite), puis ouvre le navigateur.
# Prerequis : avoir execute install.bat une fois.

$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$root = $PSScriptRoot

# Journaux : logs\start.log, logs\backend.log, logs\frontend.log
$logDir = Join-Path $root 'logs'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
Start-Transcript -Path (Join-Path $logDir 'start.log') -Force | Out-Null

$BackendHost  = '127.0.0.1'
$BackendPort  = 8000
$FrontendPort = 5173
$AppUrl       = "http://localhost:$FrontendPort"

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

$backendProcess = $null
$frontendProcess = $null

try {
    Update-SessionPath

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

    Write-Host 'Demarrage du backend...' -ForegroundColor Cyan
    # Escape paths as PowerShell literals, then encode the entire child command.
    $safeRoot = $root.Replace("'", "''")
    $safeLogDir = $logDir.Replace("'", "''")
    $backendCmd = "`$host.UI.RawUI.WindowTitle = 'Phyrexian - Backend'; `$env:NO_COLOR = '1'; Set-Location -LiteralPath '$safeRoot'; Remove-Item -LiteralPath '$safeLogDir\backend.log' -ErrorAction SilentlyContinue; cmd /c 'uv run uvicorn backend.app.main:app --host $BackendHost --port $BackendPort 2>&1' | ForEach-Object { `$_; Add-Content -LiteralPath '$safeLogDir\backend.log' -Value `$_ -Encoding UTF8 }"
    $backendEncoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($backendCmd))
    $backendProcess = Start-Process powershell -ArgumentList '-NoProfile', '-EncodedCommand', $backendEncoded -PassThru

    Write-Host 'Demarrage du frontend...' -ForegroundColor Cyan
    $frontendCmd = "`$host.UI.RawUI.WindowTitle = 'Phyrexian - Frontend'; `$env:NO_COLOR = '1'; Set-Location -LiteralPath '$safeRoot'; Remove-Item -LiteralPath '$safeLogDir\frontend.log' -ErrorAction SilentlyContinue; cmd /c 'pnpm --dir frontend dev --host 127.0.0.1 --port $FrontendPort --strictPort 2>&1' | ForEach-Object { `$_; Add-Content -LiteralPath '$safeLogDir\frontend.log' -Value `$_ -Encoding UTF8 }"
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
    Write-Host "Application ouverte : $AppUrl" -ForegroundColor Green
    Write-Host "Pour arreter : ferme les fenetres 'Phyrexian - Backend' et 'Phyrexian - Frontend'."
    Stop-Transcript | Out-Null
    exit 0
}
catch {
    # Only stop windows started by this failed attempt, never existing services.
    foreach ($process in @($backendProcess, $frontendProcess)) {
        if ($null -ne $process -and -not $process.HasExited) {
            # Include uv/pnpm and server descendants; stopping only PowerShell
            # would leave ports occupied after a failed launch.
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
