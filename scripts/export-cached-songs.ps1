param(
    [string]$OutDir = "docs\fetches\consolidated",
    [int]$Workers = 6,
    [int]$TimeoutSeconds = 60,
    [int]$Retries = 2,
    [int]$Limit = 0
)

$ErrorActionPreference = "Stop"
$Root = Resolve-Path (Join-Path $PSScriptRoot "..")
Set-Location $Root
$env:PYTHONDONTWRITEBYTECODE = "1"
$env:PYTHONUTF8 = "1"

$argsList = @(
    ".\tools\export_cached_songs.py",
    "--out-dir", $OutDir,
    "--workers", "$Workers",
    "--timeout-seconds", "$TimeoutSeconds",
    "--retries", "$Retries"
)

if ($Limit -gt 0) {
    $argsList += @("--limit", "$Limit")
}

python @argsList
