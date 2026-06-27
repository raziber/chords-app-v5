param(
    [Parameter(Mandatory = $true)]
    [string]$UrlsFile,
    [string]$RunName = "",
    [int]$MaxRounds = 5,
    [double]$GapSeconds = 3,
    [int]$TimeoutSeconds = 60,
    [switch]$SaveArtifacts,
    [switch]$SaveHtml,
    [switch]$NoCacheFirst
)

$ErrorActionPreference = "Stop"
$Root = Resolve-Path (Join-Path $PSScriptRoot "..")
Set-Location $Root
$env:PYTHONDONTWRITEBYTECODE = "1"
$env:PYTHONUTF8 = "1"

$argsList = @(
    ".\tools\ug_retry_until_success.py",
    "--urls-file", $UrlsFile,
    "--max-rounds", "$MaxRounds",
    "--gap-seconds", "$GapSeconds",
    "--timeout-seconds", "$TimeoutSeconds"
)

if ($RunName) {
    $argsList += @("--run-name", $RunName)
}
if ($SaveArtifacts) {
    $argsList += "--save-artifacts"
}
if ($SaveHtml) {
    $argsList += "--save-html"
}
if ($NoCacheFirst) {
    $argsList += "--no-cache-first"
}

python @argsList
