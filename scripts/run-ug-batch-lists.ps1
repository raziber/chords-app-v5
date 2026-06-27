param(
    [double]$GapSeconds = 8,
    [double]$RetryGapSeconds = -1,
    [int]$TimeoutSeconds = 60,
    [string]$RunName = "",
    [string]$UrlsFile = "",
    [switch]$SaveArtifacts,
    [switch]$SaveHtml,
    [switch]$NoCacheFirst,
    [switch]$NoFinalRetry,
    [switch]$Resume,
    [int]$Limit = 0
)

$ErrorActionPreference = "Stop"
$Root = Resolve-Path (Join-Path $PSScriptRoot "..")
Set-Location $Root
$env:PYTHONDONTWRITEBYTECODE = "1"
$env:PYTHONUTF8 = "1"

$argsList = @(
    ".\tools\ug_batch_fetch_lists.py",
    "--gap-seconds", "$GapSeconds",
    "--timeout-seconds", "$TimeoutSeconds"
)

if ($RetryGapSeconds -ge 0) {
    $argsList += @("--retry-gap-seconds", "$RetryGapSeconds")
}
if ($RunName) {
    $argsList += @("--run-name", $RunName)
}
if ($UrlsFile) {
    $argsList += @("--urls-file", $UrlsFile)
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
if ($NoFinalRetry) {
    $argsList += "--no-final-retry"
}
if ($Resume) {
    $argsList += "--resume"
}
if ($Limit -gt 0) {
    $argsList += @("--limit", "$Limit")
}

python @argsList
