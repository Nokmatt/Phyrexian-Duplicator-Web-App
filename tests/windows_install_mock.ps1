param([Parameter(Mandatory=$true)][string]$Project, [Parameter(Mandatory=$true)][string]$TestRoot)
$ErrorActionPreference = 'Stop'
$root = Join-Path $TestRoot 'mock-install'
New-Item -ItemType Directory -Path $root | Out-Null
$wrapper = @"
`$ErrorActionPreference = 'Stop'
function global:Get-Command {
  [CmdletBinding()]
  param([string]`$Name)
  if (`$Name -eq 'winget' -and `$env:SCENARIO -in @('no-winget-tools', 'no-winget-missing')) { return }
  if (`$Name -eq 'uv' -and `$env:SCENARIO -eq 'no-winget-missing') { return }
  if (`$env:SCENARIO -eq 'virgin' -and `$Name -eq 'uv' -and -not `$env:MOCK_UV) { return }
  if (`$env:SCENARIO -eq 'virgin' -and `$Name -eq 'node' -and -not `$env:MOCK_NODE) { return }
  if (`$env:SCENARIO -eq 'virgin' -and `$Name -eq 'pnpm' -and -not `$env:MOCK_PNPM) { return }
  Microsoft.PowerShell.Core\Get-Command -Name `$Name
}
function global:winget {
  if (`$env:SCENARIO -ne 'virgin') { throw 'winget interdit durant ce test hors ligne' }
  if (`$args -contains 'astral-sh.uv') { `$env:MOCK_UV = 'yes' }
  if (`$args -contains 'OpenJS.NodeJS.LTS') { `$env:MOCK_NODE = 'yes' }
  `$global:LASTEXITCODE = 0
}
function global:uv {
  `$global:LASTEXITCODE = 0
  if (`$args[0] -eq '--version') { 'uv mock'; return }
  if (`$args[0] -eq 'sync' -and `$env:SCENARIO -eq 'uv-fail') { `$global:LASTEXITCODE = 47 }
}
function global:node { `$global:LASTEXITCODE = 0; 'v26.12.1' }
function global:npm { if (`$env:SCENARIO -eq 'virgin') { `$env:MOCK_PNPM='yes'; `$global:LASTEXITCODE=0 } else { `$global:LASTEXITCODE=49 } }
function global:pnpm {
  `$global:LASTEXITCODE = 0
  if (`$args[0] -eq '-v') { '11.25.0'; return }
  if (`$env:SCENARIO -eq 'pnpm-fail') { `$global:LASTEXITCODE = 48 }
}
& (Join-Path `$PSScriptRoot 'install.ps1')
exit `$LASTEXITCODE
"@
$scenarios = @(@{Name='success'; Expected=0}, @{Name='uv-fail'; Expected=1}, @{Name='pnpm-fail'; Expected=1}, @{Name='virgin'; Expected=0}, @{Name='no-winget-tools'; Expected=0}, @{Name='no-winget-missing'; Expected=1})
$failed = $false
foreach ($scenario in $scenarios) {
  $dir=Join-Path $root $scenario.Name
  New-Item -ItemType Directory -Path $dir | Out-Null
  Copy-Item -LiteralPath (Join-Path $Project 'install.ps1') -Destination $dir
  [IO.File]::WriteAllText((Join-Path $dir 'wrapper.ps1'),$wrapper,[Text.UTF8Encoding]::new($false))
  $env:SCENARIO = $scenario.Name
  $result = & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $dir 'wrapper.ps1') 2>&1 | Out-String
  $code = $LASTEXITCODE
  if ($code -eq $scenario.Expected) { Write-Output "PASS $($scenario.Name) code=$code" }
  else { $failed=$true; Write-Output "FAIL $($scenario.Name) code=$code expected=$($scenario.Expected)`n$result" }
}
Write-Output "Dossier des journaux de test : $root"
if ($failed) { exit 1 }