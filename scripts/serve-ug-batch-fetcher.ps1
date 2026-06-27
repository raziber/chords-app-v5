param(
    [int]$Port = 8766
)

$ErrorActionPreference = "Stop"
$Root = Resolve-Path (Join-Path $PSScriptRoot "..")
Set-Location $Root

python .\tools\ug_batch_fetch_server.py --port $Port
